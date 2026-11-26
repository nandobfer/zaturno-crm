import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../../helpers/plan-limits'
import { memoryCollection } from '../../../helpers/mongo-memory'
import { companyCtx, IDS } from '../../../helpers/auth'

// Documento gravado na coleção em memória (leitura livre nas assertivas).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Stored = Record<string, any>

const CAMPAIGN = 'c0c0c0c0c0c0c0c0c0c0c0c0'
const NOW = new Date('2026-11-18T15:00:00Z')

const mocks = vi.hoisted(() => ({
  campaigns: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>,
  recipients: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>,
  recordAudit: vi.fn(),
  replan: vi.fn(),
  discard: vi.fn(),
  spendState: vi.fn(),
}))

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../../helpers/whatsapp-web')).noWebInstancesMock())
// ZC-47: a guarda de gasto confere se o número é de WhatsApp Web (sem conexão real ao banco).
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ spendDecisionState: mocks.spendState }))
vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Campaign', () => ({ get Campaign() { return mocks.campaigns } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ get CampaignRecipient() { return mocks.recipients } }))
vi.mock('@/features/campaigns/services/campaign-goal-timing', () => ({ replanFromNow: mocks.replan }))
vi.mock('@/features/campaigns/services/campaign-change-discard', () => ({ discardPendingChange: mocks.discard }))

import { runDispatchAction } from '@/features/campaigns/dispatch/actions'
import { assertQuotaAvailable, consumeQuota, PlanLimitError, releaseQuota } from '@/features/company-plan/services/plan-limits'

const campaign = (over: Record<string, unknown> = {}) => ({ _id: CAMPAIGN, companyId: IDS.companyA, status: 'em_disparo', agenda: { inicio: new Date('2026-11-20T12:00:00Z') }, disparo: { iniciadoEm: null }, ...over })
const stored = () => mocks.campaigns.docs[0] as Stored

beforeEach(() => {
  vi.clearAllMocks()
  mocks.spendState.mockResolvedValue({ forNumber: () => ({ acaoEfetiva: 'so_avisar' }) })
  mocks.recipients = memoryCollection([
    { _id: 'r1', companyId: IDS.companyA, campaignId: CAMPAIGN, status: 'pendente' },
    { _id: 'r2', companyId: IDS.companyA, campaignId: CAMPAIGN, status: 'enviado' },
  ])
})

describe('ações de disparo no CRM', () => {
  it.each([['start', 'agendada'], ['resume', 'pausada']] as const)('recusa %s com 409 se o limite de gasto foi atingido', async (action, status) => {
    const blocked = 'a'.repeat(24)
    const available = 'b'.repeat(24)
    const forNumber = vi.fn((id: string | null) => id === blocked
      ? { escopo: 'numero', consumo: 100, limites: { numero: 100 }, aoAtingir: 'pausar_campanhas', acaoEfetiva: 'pausar_campanhas' }
      : { acaoEfetiva: 'so_avisar' })
    mocks.campaigns = memoryCollection([campaign({ status, whatsappNumberId: blocked })])
    mocks.spendState.mockResolvedValue({ plano: { limite: null }, forNumber })
    await expect(runDispatchAction(companyCtx(['admin']), stored() as never, action, NOW)).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_SPEND_LIMIT' })
    expect(stored().status).toBe(status)
    expect(consumeQuota).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    mocks.campaigns = memoryCollection([campaign({ status, whatsappNumberId: available })])
    await runDispatchAction(companyCtx(['admin']), stored() as never, action, NOW)
    expect(stored().status).toBe(action === 'start' ? 'em_disparo' : 'agendada')
    expect(forNumber.mock.calls).toEqual([[blocked], [available]])
  })
  it('pausar grava a pausa pedida no CRM (não automática) e audita', async () => {
    mocks.campaigns = memoryCollection([campaign()])
    await runDispatchAction(companyCtx(['admin']), campaign() as never, 'pause', NOW)
    expect(stored()).toMatchObject({ status: 'pausada', disparo: { pausa: { motivo: 'REQUESTED', desde: NOW } } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Campanha', acao: 'ATUALIZAR', depois: expect.objectContaining({ status: 'pausada', acao: 'pausar' }) }))
  })

  it('retomar volta a "em envio" se já começou, senão a "agendada"; limpa pausa, limitação e cursor', async () => {
    mocks.campaigns = memoryCollection([campaign({ status: 'pausada', disparo: { iniciadoEm: NOW, pausa: { motivo: 'ACCOUNT_RESTRICTED' }, limitacao: { motivo: 'RATE_LIMITED' }, cursorEnvio: NOW } })])
    await runDispatchAction(companyCtx(['admin']), stored() as never, 'resume', NOW)
    expect(stored()).toMatchObject({ status: 'em_disparo', disparo: { pausa: null, limitacao: null, cursorEnvio: null } })
    mocks.campaigns = memoryCollection([campaign({ status: 'pausada', disparo: { iniciadoEm: null } })])
    await runDispatchAction(companyCtx(['admin']), stored() as never, 'resume', NOW)
    expect(stored().status).toBe('agendada')
  })

  it('iniciar agora move o início para agora, começa o envio e replaneja as metas', async () => {
    mocks.campaigns = memoryCollection([campaign({ status: 'agendada' })])
    await runDispatchAction(companyCtx(['admin']), stored() as never, 'start', NOW)
    expect(stored()).toMatchObject({ status: 'em_disparo', agenda: { inicio: NOW }, disparo: { iniciadoEm: NOW } })
    expect(mocks.replan).toHaveBeenCalled()
  })

  it('limite do plano (ZC-12): disparar agora consome 1 campanha e o público inteiro, uma vez só; sem saldo, nada muda', async () => {
    mocks.campaigns = memoryCollection([campaign({ status: 'agendada' })])
    vi.mocked(consumeQuota).mockRejectedValueOnce(new PlanLimitError({ feature: 'campanhas_mes', plano: 'Lua', limite: 1, necessario: 1, saldo: 0 }, true))
    await expect(runDispatchAction(companyCtx(['admin']), stored() as never, 'start', NOW)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(stored().status).toBe('agendada')
    await runDispatchAction(companyCtx(['admin']), stored() as never, 'start', NOW)
    expect(consumeQuota).toHaveBeenLastCalledWith(IDS.companyA, [{ feature: 'campanhas_mes', n: 1 }, { feature: 'destinatarios_mes', n: 2 }], { batch: true, now: NOW })
    // Já disparou: pausar e iniciar de novo não conta outra vez.
    vi.mocked(consumeQuota).mockClear()
    mocks.campaigns.docs[0]!.status = 'pausada'
    await runDispatchAction(companyCtx(['admin']), stored() as never, 'resume', NOW)
    expect(consumeQuota).not.toHaveBeenCalled()
    expect(assertQuotaAvailable).not.toHaveBeenCalled()
  })

  it('limite do plano (ZC-12): retomar campanha que ainda não disparou só confere o saldo; corrida no disparo devolve a reserva', async () => {
    mocks.campaigns = memoryCollection([campaign({ status: 'pausada', disparo: { iniciadoEm: null } })])
    vi.mocked(assertQuotaAvailable).mockRejectedValueOnce(new PlanLimitError({ feature: 'destinatarios_mes', plano: 'Lua', limite: 1, necessario: 2, saldo: 1 }, true))
    await expect(runDispatchAction(companyCtx(['admin']), stored() as never, 'resume', NOW)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(stored().status).toBe('pausada')
    expect(consumeQuota).not.toHaveBeenCalled()
    mocks.campaigns = memoryCollection([campaign({ status: 'pausada' })])
    await expect(runDispatchAction(companyCtx(['admin']), campaign({ status: 'agendada' }) as never, 'start', NOW)).rejects.toMatchObject({ code: 'STALE_CAMPAIGN' })
    expect(releaseQuota).toHaveBeenCalledTimes(1)
  })

  it('concluir e abortar cancelam só os pendentes; abortar descarta a alteração pendente', async () => {
    mocks.campaigns = memoryCollection([campaign()])
    await runDispatchAction(companyCtx(['admin']), campaign() as never, 'abort', NOW)
    expect(stored()).toMatchObject({ status: 'abortada', disparo: { concluidoEm: NOW, cancelados: 1, lease: null } })
    expect(mocks.recipients.docs.map((doc) => doc.status)).toEqual(['cancelado', 'enviado'])
    expect(mocks.discard).toHaveBeenCalledWith(IDS.companyA, expect.anything(), 'abortada', IDS.user)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ABORTAR', depois: expect.objectContaining({ cancelados: 1 }) }))
  })

  it('corrida com o motor (status mudou depois da leitura) → 409 sem gravar nada', async () => {
    mocks.campaigns = memoryCollection([campaign({ status: 'pausada' })])
    await expect(runDispatchAction(companyCtx(['admin']), campaign({ status: 'em_disparo' }) as never, 'pause', NOW)).rejects.toMatchObject({ status: 409, code: 'STALE_CAMPAIGN' })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('só altera campanha da própria empresa', async () => {
    mocks.campaigns = memoryCollection([campaign({ companyId: IDS.companyB })])
    await expect(runDispatchAction(companyCtx(['admin']), campaign() as never, 'pause', NOW)).rejects.toMatchObject({ status: 409 })
    expect(stored().status).toBe('em_disparo')
  })
})
