import { beforeEach, describe, expect, it, vi } from 'vitest'
import { billingCollection, type BillingCollection } from '../../helpers/billing-models'

const COMPANY = '65a000000000000000000001'
const mocks = vi.hoisted(() => ({
  subs: null as unknown as BillingCollection,
  cancel: vi.fn(async () => undefined),
  settings: vi.fn(),
  end: vi.fn(async () => true),
  notify: vi.fn(),
  publish: vi.fn(async () => undefined),
  audit: vi.fn(),
  dbgWarn: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: mocks.dbgWarn, info: vi.fn() }) }))
vi.mock('@/lib/db/models/BillingSubscription', () => ({ get BillingSubscription() { return mocks.subs } }))
vi.mock('@/lib/db/models/BillingCheckoutIntent', () => ({ BillingCheckoutIntent: {} }))
vi.mock('@/lib/db/models/BillingPayment', () => ({ BillingPayment: {} }))
vi.mock('@/lib/db/models/Company', () => ({ Company: {} }))
vi.mock('@/lib/payments/resolve', () => ({
  loadPaymentsSettings: mocks.settings,
  isPaymentsReady: (s: { gatewayId: string | null; apiKey: string | null }) => Boolean(s.gatewayId && s.apiKey),
  buildGateway: () => ({ id: 'abacatepay', cancelSubscription: mocks.cancel }),
}))
vi.mock('@/features/billing/services/apply-plan', () => ({ applySubscribedPlan: vi.fn(), endSubscribedPlan: mocks.end, SYSTEM_ACTOR: { userId: 'system', authId: 'system' } }))
vi.mock('@/features/company-plan/services/plan-limits', () => ({ notifyTotalChanged: mocks.notify }))
vi.mock('@/features/company-plan/services/plan-events', () => ({ publishCompanyBillingChanged: mocks.publish }))

import { describeRoutineSummary, runBillingRoutine } from '@/features/billing/services/billing-routine'

const CHARGE = new Date('2026-12-05T15:00:00Z')
const H = 60 * 60 * 1000

const subscription = (over: Record<string, unknown> = {}) => ({
  _id: 's00000000000000000000001',
  companyId: COMPANY,
  gateway: 'abacatepay',
  modo: 'teste',
  tipo: 'plano',
  subscriptionId: 'subs_1',
  planoId: 'terra',
  quantidade: 1,
  estado: 'ativa',
  vigente: true,
  periodoInicio: new Date('2026-11-05T15:00:00Z'),
  periodoFim: CHARGE,
  proximaCobranca: CHARGE,
  cancelamentoAgendadoPara: CHARGE,
  enviadoAoGatewayEm: null,
  acessoAte: null,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.subs = billingCollection([], [subscription()])
  mocks.settings.mockResolvedValue({ gatewayId: 'abacatepay', apiKey: 'abc_dev_x', modo: 'teste', keyMatchesMode: true })
})

describe('rotina "pagamentos" (ZC-23, §8.2)', () => {
  it('envia o cancelamento a partir de 24 h antes da cobrança (24 h e 1 min antes ainda não; 24 h antes, sim)', async () => {
    await runBillingRoutine(new Date(CHARGE.getTime() - 24 * H - 60_000))
    expect(mocks.cancel).not.toHaveBeenCalled()
    const summary = await runBillingRoutine(new Date(CHARGE.getTime() - 24 * H))
    expect(mocks.cancel).toHaveBeenCalledWith('subs_1')
    expect(summary).toEqual({ enviados: 1, encerrados: 0, falhas: 0 })
    expect(mocks.subs.docs[0]).toMatchObject({ acessoAte: CHARGE })
    expect(mocks.subs.docs[0]!.enviadoAoGatewayEm).toBeInstanceOf(Date)
  })

  it('idempotente: depois do envio não chama o gateway de novo', async () => {
    const at = new Date(CHARGE.getTime() - 2 * H)
    await runBillingRoutine(at)
    await runBillingRoutine(at)
    expect(mocks.cancel).toHaveBeenCalledTimes(1)
  })

  it('gateway fora do ar: conta como falha, não marca envio e tenta de novo na próxima rodada', async () => {
    mocks.cancel.mockRejectedValueOnce(new Error('timeout'))
    const at = new Date(CHARGE.getTime() - 2 * H)
    const summary = await runBillingRoutine(at)
    expect(summary.falhas).toBe(1)
    expect(mocks.subs.docs[0]!.enviadoAoGatewayEm).toBeNull()
    expect(mocks.dbgWarn).toHaveBeenCalled()
    await runBillingRoutine(at)
    expect(mocks.subs.docs[0]!.enviadoAoGatewayEm).toBeInstanceOf(Date)
  })

  it('integração sem chave: os agendados aguardam, com o aviso no canal da integração', async () => {
    mocks.settings.mockResolvedValue({ gatewayId: null, apiKey: null, modo: 'teste' })
    const summary = await runBillingRoutine(new Date(CHARGE.getTime() - H))
    expect(summary.falhas).toBe(1)
    expect(mocks.cancel).not.toHaveBeenCalled()
    expect(mocks.dbgWarn).toHaveBeenCalledWith(expect.stringContaining('aguardando'))
  })

  it('fim do período: encerra o acesso; plano volta ao padrão (ou segue a sobreposição); vagas saem do limite', async () => {
    mocks.subs = billingCollection([], [
      subscription({ estado: 'cancelada', acessoAte: CHARGE, cancelamentoAgendadoPara: null }),
      subscription({ _id: 's00000000000000000000002', subscriptionId: 'subs_2', tipo: 'vagas', vigente: false, estado: 'cancelada', acessoAte: CHARGE, cancelamentoAgendadoPara: null }),
    ])
    const summary = await runBillingRoutine(new Date(CHARGE.getTime() + 1000))
    expect(summary.encerrados).toBe(2)
    expect(mocks.subs.docs.every((doc) => doc.estado === 'encerrada')).toBe(true)
    expect(mocks.end).toHaveBeenCalledWith(COMPANY, expect.any(Date), 'Fim do período pago')
    expect(mocks.notify).toHaveBeenCalledWith(COMPANY, 'usuarios')
    expect(describeRoutineSummary(summary)).toBe('0 cancelamento(s) enviado(s), 2 acesso(s) encerrado(s), 0 falha(s)')
  })

  it('no mesmo dia: o cancelamento enviado prevalece e, no fim do período, o acesso acaba', async () => {
    await runBillingRoutine(new Date(CHARGE.getTime() - H))
    const after = await runBillingRoutine(new Date(CHARGE.getTime() + H))
    expect(after.encerrados).toBe(1)
    expect(mocks.subs.docs[0]!.estado).toBe('encerrada')
  })
})
