import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock, campaignPlanQuotaMock } from '../../../helpers/plan-limits'

// Documento gravado na coleção em memória (leitura livre nas assertivas).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Stored = Record<string, any>

const COMPANY = 'a0a0a0a0a0a0a0a0a0a0a0a0'
const CAMPAIGN = 'c0c0c0c0c0c0c0c0c0c0c0c0'
const NUMBER = 'd0d0d0d0d0d0d0d0d0d0d0d0'
const NOW = new Date('2026-11-18T15:00:00Z') // quarta, 12:00 em Brasília

const mocks = vi.hoisted(() => ({
  campaigns: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>,
  recipients: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>,
  number: null as Record<string, unknown> | null,
  stored: { limiteTier: 'TIER_1K', qualidade: 'GREEN' } as Record<string, unknown>,
  used24h: 0,
  template: { dto: { templateId: 't1' }, number: {} } as unknown,
  sendOutbound: vi.fn(),
  metaCodes: new Map<string, number>(),
  attempts: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>,
  applyRecipientSent: vi.fn(),
  publish: vi.fn(),
}))

vi.mock('@/lib/db/models/WhatsAppSentMessage', () => ({ WhatsAppSentMessage: { updateMany: vi.fn(async () => ({ modifiedCount: 0 })) } }))
vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/features/campaigns/dispatch/plan-quota', () => campaignPlanQuotaMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/db/models/Campaign', () => ({ get Campaign() { return mocks.campaigns } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ get CampaignRecipient() { return { ...mocks.recipients, exists: (filter: Record<string, unknown>) => mocks.recipients.findOne(filter).lean() } } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: {
  findById: () => ({ select: () => ({ lean: async () => mocks.stored }) }),
  find: () => ({ select: () => ({ lean: async () => [{ companyId: COMPANY }] }) }),
} }))
vi.mock('@/lib/db/models/Message', () => ({ Message: { findOne: () => ({ lean: async () => null }) } }))
vi.mock('@/features/proposals/services/proposal-send-service', () => ({ applyProposalDeliveryStatus: vi.fn() }))
vi.mock('@/features/funnel/services/quote-send-service', () => ({ applyQuoteDeliveryStatus: vi.fn() }))
vi.mock('@/lib/db/models/WhatsAppSendAttempt', () => ({
  WhatsAppSendAttempt: { findOne: (filter: { idempotencyKey: string; state?: string }) => filter.state ? mocks.attempts.findOne(filter) : ({ select: () => ({ lean: async () => (mocks.metaCodes.has(filter.idempotencyKey) ? { result: { metaCode: mocks.metaCodes.get(filter.idempotencyKey) } } : null) }) }) },
}))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never))
vi.mock('@/features/whatsapp/idempotency/send-attempts', () => ({ templateRecipientsLast24h: vi.fn(async () => mocks.used24h) }))
vi.mock('@/features/whatsapp/templates/template-service', () => ({
  findApprovedCompanyTemplate: vi.fn(async () => mocks.template),
  // Template do envio já aceito: disponível mesmo com o número desativado.
  findSentTemplate: vi.fn(async () => ({ templateId: 't1' })),
}))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound }))
vi.mock('@/features/campaigns/services/dispatch-data', () => ({
  channelUserIdOf: (celular: string) => `55${celular}`,
  loadRecipientContexts: vi.fn(async (_companyId: string, recipients: Array<{ _id: string; contactId: string | null }>) =>
    recipients.map((recipient) => ({ recipient, celular: recipient.contactId ? '41999990000' : null, data: { contato: { nome: 'Ana' } } })),
  ),
}))
vi.mock('@/features/campaigns/dispatch/message-builder', () => ({
  buildCampaignBase: vi.fn(async () => ({ texto: 'Olá' })),
  instructionFor: () => ({ type: 'template', templateName: 'promo', parameters: {} }),
  renderFor: () => 'Olá Ana',
}))
vi.mock('@/features/campaigns/dispatch/recipient-sent', () => ({ applyRecipientSent: mocks.applyRecipientSent }))

import { memoryCollection as collection } from '../../../helpers/mongo-memory'
import { runCampaignDispatchTick } from '@/features/campaigns/dispatch/engine'
import { failPendingCampaignsOfNumber } from '@/features/campaigns/dispatch/number-removed'
import { consumeCampaignDispatch } from '@/features/campaigns/dispatch/plan-quota'
import { PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { applyStatusEvent } from '@/features/whatsapp/status/message-status-service'

const campaign = (over: Record<string, unknown> = {}) => ({
  _id: CAMPAIGN, companyId: COMPANY, whatsappNumberId: NUMBER, status: 'agendada', template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR' },
  agenda: { inicio: new Date('2026-11-18T12:00:00Z'), janela: { de: '08:30', ate: '17:30' }, porMinuto: 20 },
  disparo: { iniciadoEm: null, lease: null, cursorEnvio: null, pausa: null, limitacao: null }, ...over,
})
const recipient = (n: number, over: Record<string, unknown> = {}) => ({
  _id: `r${String(n).padStart(23, '0')}`, companyId: COMPANY, campaignId: CAMPAIGN, clientId: 'b0', contactId: `k${n}`, status: 'pendente', envio: null, ...over,
})
const tick = (owner = 'eu') => runCampaignDispatchTick({ budgetMs: 60_000, now: () => NOW, owner })
const stored = () => mocks.campaigns.docs[0] as Stored
const recipientsByStatus = (status: string) => mocks.recipients.docs.filter((doc) => doc.status === status)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.campaigns = collection([campaign()])
  mocks.recipients = collection([recipient(1), recipient(2), recipient(3)])
  mocks.number = { id: NUMBER, companyId: COMPANY, wabaId: 'w1', phoneNumberId: 'p1', ativo: true }
  mocks.stored = { limiteTier: 'TIER_1K', qualidade: 'GREEN' }
  mocks.used24h = 0
  mocks.template = { dto: { templateId: 't1' }, number: {} }
  mocks.metaCodes = new Map()
  mocks.attempts = collection()
  let n = 0
  mocks.sendOutbound.mockImplementation(async () => ({ status: 'sent', providerMessageId: `wamid.${++n}` }))
})

describe('motor de disparo de campanhas', () => {
  it('preserva entrega e cobrança notificadas antes do vencimento da reserva após a queda do motor', async () => {
    const id = 'a00000000000000000000001'
    const key = `campaign:${CAMPAIGN}:${id}:2`
    const acceptedAt = new Date(NOW.getTime() - 180_000)
    const deliveredAt = new Date(NOW.getTime() - 120_000)
    mocks.campaigns = collection([campaign({ status: 'em_disparo' })])
    mocks.recipients = collection([recipient(1, { _id: id, envio: { reservadoAte: new Date(NOW.getTime() - 60_000), seq: 2 } })])
    mocks.attempts = collection([{ companyId: COMPANY, phoneNumberId: 'p1', idempotencyKey: key, state: 'completed', result: { status: 'sent', providerMessageId: 'wamid.aceito' }, updatedAt: acceptedAt }])
    mocks.number = { ...mocks.number, ativo: false }
    await failPendingCampaignsOfNumber(COMPANY, NUMBER, 'desativado', acceptedAt)
    expect(recipientsByStatus('pendente')).toHaveLength(1)
    const delivery = { wabaId: 'w1', phoneNumberId: 'p1', recipientId: '55', id: 'wamid.aceito', status: 'delivered', timestamp: deliveredAt, errors: [], pricing: { billable: true, category: 'marketing', pricingModel: 'PMP', type: 'regular' } }
    expect(await applyStatusEvent({ ...delivery, phoneNumberId: 'p2' })).toBe('not_found')
    expect(recipientsByStatus('pendente')).toHaveLength(1)
    expect(await applyStatusEvent(delivery)).toBe('updated')
    // O webhook avançou o destinatário: ele registra a conversa e o lead, porque o motor não o verá mais.
    expect(mocks.applyRecipientSent).toHaveBeenCalledOnce()
    expect(mocks.applyRecipientSent).toHaveBeenCalledWith(expect.objectContaining({ providerMessageId: 'wamid.aceito', texto: 'Olá Ana', sentAt: acceptedAt, recipient: expect.objectContaining({ _id: id, status: 'entregue' }) }))
    // Status seguinte não repete o registro.
    expect(await applyStatusEvent({ ...delivery, status: 'read', timestamp: NOW, pricing: null })).toBe('updated')
    await tick('nova-instancia')
    expect(mocks.applyRecipientSent).toHaveBeenCalledOnce()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(recipientsByStatus('lida')).toEqual([expect.objectContaining({ _id: id, providerMessageId: 'wamid.aceito', enviadoEm: acceptedAt, entregueEm: deliveredAt, lidaEm: NOW, cobranca: { categoria: 'MARKETING', cobravel: true, tipo: 'regular' } })])
    expect(stored().status).toBe('concluida')
  })
  it('ZC-90 F20: retomada com o número ativo reusa a chave e grava os horários ORIGINAIS do aceite, não os da retomada', async () => {
    const chamadaEm = new Date(NOW.getTime() - 300_000)
    const aceitoEm = new Date(NOW.getTime() - 299_900)
    mocks.campaigns = collection([campaign({ status: 'em_disparo' })])
    mocks.recipients = collection([recipient(1, { envio: { reservadoAte: new Date(NOW.getTime() - 1), seq: 2, tentativas: 0 } })])
    // O `sendOutbound` devolve o resultado guardado da chave (com os horários do aceite original).
    mocks.sendOutbound.mockResolvedValueOnce({ status: 'sent', providerMessageId: 'wamid.antigo', chamadaEm, aceitoEm })
    await tick('instancia')
    expect(recipientsByStatus('enviado')).toEqual([expect.objectContaining({ providerMessageId: 'wamid.antigo', envioIniciadoEm: chamadaEm, envioAceitoEm: aceitoEm })])
  })

  it('retoma após interrupção entre o aceite persistido e a gravação do destinatário, sem reenviar', async () => {
    const acceptedAt = new Date(NOW.getTime() - 600_000)
    const expired = { reservadoAte: new Date(NOW.getTime() - 1), seq: 2, tentativas: 1 }
    const first = recipient(1, { envio: expired })
    const second = recipient(2, { envio: expired })
    const key = `campaign:${CAMPAIGN}:${first._id}:2`
    mocks.campaigns = collection([campaign({ status: 'em_disparo' })])
    mocks.recipients = collection([first, second])
    mocks.attempts = collection([
      { companyId: COMPANY, idempotencyKey: key, state: 'completed', result: { status: 'sent', providerMessageId: 'wamid.persistido' }, updatedAt: acceptedAt },
      { companyId: 'b0b0b0b0b0b0b0b0b0b0b0b0', idempotencyKey: `campaign:${CAMPAIGN}:${second._id}:2`, state: 'completed', result: { status: 'sent', providerMessageId: 'wamid.outra-empresa' }, updatedAt: acceptedAt },
    ])
    mocks.number = { ...mocks.number, ativo: false }
    await tick('nova-instancia')
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(recipientsByStatus('enviado')).toEqual([expect.objectContaining({ _id: first._id, enviadoEm: acceptedAt, providerMessageId: 'wamid.persistido', envio: expect.objectContaining({ chave: key, tentativas: 2 }) })])
    expect(recipientsByStatus('falha')).toEqual([expect.objectContaining({ _id: second._id, falha: expect.objectContaining({ code: 'WHATSAPP_NUMBER_INACTIVE' }) })])
    // Conversa e lead do envio recuperado.
    expect(mocks.applyRecipientSent).toHaveBeenCalledOnce()
    expect(mocks.applyRecipientSent).toHaveBeenCalledWith(expect.objectContaining({ providerMessageId: 'wamid.persistido', texto: 'Olá Ana', sentAt: acceptedAt, recipient: expect.objectContaining({ _id: first._id, status: 'enviado' }), campaign: expect.objectContaining({ _id: CAMPAIGN }) }))
    expect(stored().status).toBe('concluida')
  })
  it('desativação enquanto a Meta processa preserva o aceite e não envia os demais', async () => {
    mocks.recipients = collection([1, 2, 3].map((n) => recipient(n, { envio: { tentativas: 0, reservadoAte: null, proximaTentativaEm: null, chave: null, seq: 0 } })))
    let during: unknown
    mocks.sendOutbound.mockImplementationOnce(async () => {
      mocks.number = { ...mocks.number, ativo: false }
      await failPendingCampaignsOfNumber(COMPANY, NUMBER, 'desativado', NOW)
      during = { status: stored().status, lease: stored().disparo.lease, pending: recipientsByStatus('pendente').length }
      return { status: 'sent', providerMessageId: 'wamid.aceita' }
    })
    await tick()
    expect(during).toMatchObject({ status: 'em_disparo', lease: { owner: 'eu' }, pending: 1 })
    expect(mocks.sendOutbound).toHaveBeenCalledOnce()
    expect(recipientsByStatus('enviado')[0]?.providerMessageId).toBe('wamid.aceita')
    expect(recipientsByStatus('falha')).toHaveLength(2)
    expect(mocks.applyRecipientSent).toHaveBeenCalledOnce()
    expect(stored()).toMatchObject({ status: 'concluida', disparo: { motivoConclusao: 'O número de envio da campanha foi desativado.' } })
  })
  it('agendada com início vencido, na janela: começa, envia todos com chave por destinatário e conclui', async () => {
    const result = await tick()
    expect(result).toEqual({ campanhas: 1, enviados: 3, falhas: 0 })
    expect(mocks.sendOutbound.mock.calls.map(([input]) => input.idempotencyKey)).toEqual([1, 2, 3].map((n) => `campaign:${CAMPAIGN}:${recipient(n)._id}:0`))
    // ZC-37: o envio sai pelo número de envio da campanha.
    expect(mocks.sendOutbound.mock.calls[0]![0]).toMatchObject({ companyId: COMPANY, to: '5541999990000', correlationId: CAMPAIGN, whatsappNumberId: NUMBER })
    expect(recipientsByStatus('enviado').map((doc) => doc.providerMessageId)).toEqual(['wamid.1', 'wamid.2', 'wamid.3'])
    expect(mocks.applyRecipientSent).toHaveBeenCalledTimes(3)
    expect(stored().status).toBe('concluida')
    expect(stored().disparo.iniciadoEm).toEqual(NOW)
    expect(stored().disparo.lease).toBeNull()
  })

  it('ZC-45: o envio da campanha leva a origem "campanha" e a categoria do template (registro de custo)', async () => {
    mocks.campaigns = collection([campaign({ template: { ...campaign().template, categoria: 'MARKETING' } })])
    await tick()
    expect(mocks.sendOutbound.mock.calls[0]![0]).toMatchObject({ origem: 'campanha', templateCategoria: 'MARKETING' })
  })

  it('respeita o ritmo: 2 msg/min recupera no máximo 1 minuto de atraso e guarda o cursor', async () => {
    mocks.campaigns = collection([campaign({ status: 'em_disparo', agenda: { ...campaign().agenda, porMinuto: 2 } })])
    mocks.recipients = collection([1, 2, 3, 4, 5].map((n) => recipient(n)))
    const result = await tick()
    expect(result.enviados).toBe(3)
    expect(recipientsByStatus('pendente')).toHaveLength(2)
    expect(stored().status).toBe('em_disparo')
    expect(new Date(stored().disparo.cursorEnvio).getTime()).toBe(NOW.getTime() + 30_000)
    // No ciclo seguinte, antes do cursor, nada sai.
    mocks.sendOutbound.mockClear()
    await tick()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('fora da janela não envia nem muda o status (só solta o lease)', async () => {
    const night = new Date('2026-11-18T23:00:00Z')
    await runCampaignDispatchTick({ budgetMs: 60_000, now: () => night, owner: 'eu' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(stored().status).toBe('em_disparo')
    expect(stored().disparo.lease).toBeNull()
  })

  it('cota de 24 h da WABA esgotada: limitação, nenhum envio; cota parcial limita os envios', async () => {
    mocks.used24h = 1000
    await tick()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(stored().disparo.limitacao).toMatchObject({ motivo: 'MESSAGING_LIMIT_REACHED' })
    mocks.used24h = 999
    await tick()
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
    expect(stored().disparo.limitacao).toMatchObject({ motivo: 'MESSAGING_LIMIT_REACHED' })
  })

  it('conta restrita na Meta: pausa sozinha com o motivo, sem gastar a tentativa; ao retomar, envia com chave nova', async () => {
    mocks.sendOutbound.mockResolvedValueOnce({ status: 'failed', errorCode: 'ACCOUNT_RESTRICTED', errorMessage: 'Conta bloqueada (Meta 131031)', retryable: false })
    await tick()
    expect(stored().status).toBe('pausada')
    expect(stored().disparo.pausa).toMatchObject({ motivo: 'ACCOUNT_RESTRICTED', mensagem: 'Conta bloqueada (Meta 131031)' })
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
    const first = mocks.recipients.docs[0] as Stored
    expect(first).toMatchObject({ status: 'pendente', envio: { seq: 1, reservadoAte: null } })
    // Pausada: o motor não olha a campanha.
    await tick()
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
  })

  it('template pausado pela Meta (132015) também pausa a campanha', async () => {
    mocks.sendOutbound.mockImplementationOnce(async ({ idempotencyKey }: { idempotencyKey: string }) => {
      mocks.metaCodes.set(idempotencyKey, 132015)
      return { status: 'failed', errorCode: 'TEMPLATE_ERROR', errorMessage: 'Template pausado (Meta 132015)', retryable: false }
    })
    await tick()
    expect(stored().disparo.pausa).toMatchObject({ motivo: 'TEMPLATE_PAUSED' })
  })

  it('Meta fora do ar no primeiro envio: limitação, destinatário continua pendente sem gastar tentativa', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'failed', errorCode: 'META_UNAVAILABLE', errorMessage: 'fora', retryable: true })
    await tick()
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
    expect(stored().disparo.limitacao).toMatchObject({ motivo: 'META_UNAVAILABLE' })
    expect(recipientsByStatus('pendente')).toHaveLength(3)
    expect((mocks.recipients.docs[0] as Stored).envio.tentativas ?? 0).toBe(0)
  })

  it('falha definitiva do destinatário grava o motivo e segue para os próximos', async () => {
    mocks.sendOutbound.mockResolvedValueOnce({ status: 'failed', errorCode: 'RECIPIENT_UNAVAILABLE', errorMessage: 'Sem WhatsApp (Meta 131026)', retryable: false })
    const result = await tick()
    expect(result).toMatchObject({ enviados: 2, falhas: 1 })
    expect(recipientsByStatus('falha')[0]).toMatchObject({ falha: { code: 'RECIPIENT_UNAVAILABLE', motivo: 'Sem WhatsApp (Meta 131026)' } })
    expect(stored().status).toBe('concluida')
  })

  it('queda no meio: reserva vencida reusa a MESMA chave (sendOutbound não envia duas vezes)', async () => {
    mocks.recipients = collection([recipient(1, { envio: { reservadoAte: new Date(NOW.getTime() - 1000), seq: 0, tentativas: 0 } })])
    await tick()
    expect(mocks.sendOutbound.mock.calls[0]![0].idempotencyKey).toBe(`campaign:${CAMPAIGN}:${recipient(1)._id}:0`)
  })

  it('destinatário reservado por outra instância (reserva válida) não é enviado de novo', async () => {
    mocks.recipients = collection([recipient(1, { envio: { reservadoAte: new Date(NOW.getTime() + 60_000), seq: 0 } })])
    await tick()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('campanha com lease válido de outra instância é pulada', async () => {
    mocks.campaigns = collection([campaign({ disparo: { lease: { owner: 'outra', ate: new Date(NOW.getTime() + 60_000) } } })])
    expect(await tick()).toEqual({ campanhas: 0, enviados: 0, falhas: 0 })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('número de envio da campanha removido: pendentes falham com "não configurado" e a campanha conclui', async () => {
    mocks.number = null
    await tick()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(recipientsByStatus('falha')).toHaveLength(3)
    expect(recipientsByStatus('falha')[0]).toMatchObject({ falha: { code: 'WHATSAPP_NOT_CONFIGURED', motivo: 'O número de envio da campanha foi removido.' } })
    expect(stored().status).toBe('concluida')
    expect(stored().disparo.motivoConclusao).toBe('O número de envio da campanha foi removido.')
  })

  it('ZC-37: número de envio da campanha desativado: pendentes falham com WHATSAPP_NUMBER_INACTIVE e a campanha conclui', async () => {
    mocks.number = { id: NUMBER, companyId: COMPANY, wabaId: 'w1', phoneNumberId: 'p1', ativo: false }
    await tick()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(recipientsByStatus('falha')[0]).toMatchObject({ falha: { code: 'WHATSAPP_NUMBER_INACTIVE', motivo: 'O número de envio da campanha foi desativado.' } })
    expect(stored()).toMatchObject({ status: 'concluida', disparo: { motivoConclusao: 'O número de envio da campanha foi desativado.' } })
  })

  it('ZC-37: falhar os pendentes de um número não mexe nas campanhas de outro número', async () => {
    const { failPendingCampaignsOfNumber } = await import('@/features/campaigns/dispatch/number-removed')
    const OTHER = 'e0e0e0e0e0e0e0e0e0e0e0e0'
    mocks.campaigns = collection([campaign({ whatsappNumberId: OTHER })])
    expect(await failPendingCampaignsOfNumber(COMPANY, NUMBER, 'desativado', NOW)).toBe(0)
    expect(recipientsByStatus('pendente')).toHaveLength(3)
    expect(stored().status).toBe('agendada')
    expect(await failPendingCampaignsOfNumber(COMPANY, OTHER, 'desativado', NOW)).toBe(1)
    expect(recipientsByStatus('falha')).toHaveLength(3)
  })

  it('template deixou de estar aprovado: pausa com TEMPLATE_DISABLED antes de enviar', async () => {
    mocks.template = null
    await tick()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(stored()).toMatchObject({ status: 'pausada', disparo: { pausa: { motivo: 'TEMPLATE_DISABLED' } } })
  })

  it('limite do plano (ZC-12): agendada sem saldo de campanhas/destinatários no horário pausa com PLAN_LIMIT e não envia nada', async () => {
    vi.mocked(consumeCampaignDispatch).mockRejectedValueOnce(new PlanLimitError({ feature: 'destinatarios_mes', plano: 'Lua', limite: 100, necessario: 300, saldo: 40 }, true))
    await tick()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(stored()).toMatchObject({ status: 'pausada', disparo: { pausa: { motivo: 'PLAN_LIMIT', mensagem: expect.stringContaining('Esta operação precisa de 300, e restam 40.') }, lease: null } })
  })

  it('início no futuro: a campanha nem entra no ciclo', async () => {
    mocks.campaigns = collection([campaign({ agenda: { ...campaign().agenda, inicio: new Date(NOW.getTime() + 3_600_000) } })])
    expect((await tick()).campanhas).toBe(0)
  })
})
