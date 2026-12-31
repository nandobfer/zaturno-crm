import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ interaction: vi.fn(), consent: vi.fn(), message: vi.fn(), listed: vi.fn(), save: vi.fn(), wake: vi.fn(), audit: vi.fn(), visible: vi.fn(), conversations: [] as unknown[], interactions: [] as unknown[] }))
const list = (rows: () => unknown) => { const query = { sort: () => query, limit: () => query, lean: async () => rows() }; return query }
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (run: (session: unknown) => unknown) => run(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => list(() => mocks.conversations) } }))
vi.mock('@/lib/db/models/User', () => ({ User: {} }))
vi.mock('@/lib/db/models/MarketingConsent', () => ({ MarketingConsent: { updateOne: mocks.consent } }))
vi.mock('@/lib/db/models/MarketingConversion', () => ({ MarketingConversion: { updateOne: async () => ({ matchedCount: 1 }) } }))
vi.mock('@/lib/db/models/MarketingConversionEvidence', () => ({ MarketingConversionEvidence: { findOne: () => ({ lean: async () => null }), updateOne: mocks.save } }))
vi.mock('@/lib/db/models/MarketingInteraction', () => ({ MarketingInteraction: { find: () => list(() => mocks.interactions), findOne: () => ({ lean: mocks.interaction }) } }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({ MarketingMetaDispatch: { exists: () => Object.assign(Promise.resolve(null), { session: async () => null }) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    find: (where: unknown) => { mocks.listed(where); return list(() => []) },
    exists: (where: unknown) => { const found = Promise.resolve(mocks.message(where)); return Object.assign(found, { session: () => found }) },
  },
}))
vi.mock('@/features/conversations/services/conversation-access', () => ({ conversationScopeFilter: async () => ({}), findScopedConversation: async () => ({ _id: conversationId, contactId }) }))
vi.mock('@/features/funnel/services/lead-access', () => ({ findScopedLead: vi.fn() }))
vi.mock('@/features/whatsapp/numbers/directory', () => ({ listSendingNumbers: async () => [{ id: String(numberId), titulo: 'Vendas' }] }))
vi.mock('@/features/marketing/services/access', () => ({ assertMarketing: vi.fn() }))
vi.mock('@/features/marketing/services/events', () => ({ publishLeadOrigin: vi.fn() }))
vi.mock('@/features/marketing/services/journey-query', () => ({ visibleInteractions: () => [] }))
vi.mock('@/features/marketing/services/policy-service', async () => ({ CONVERSION_PATHS: { marco: 'ocorridaEm', venceEm: 'venceEm', versao: 'politicaVersao' }, getRetentionPolicy: async () => (await import('@/features/marketing/utils/expiration')).FACTORY_POLICY }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/enqueue', () => ({ wakeMetaDeliveries: mocks.wake }))
vi.mock('@/features/marketing/conversions/services/conversion-eligibility', () => ({ loadLeadSignals: async () => ({ contactId }) }))
vi.mock('@/features/marketing/conversions/services/conversion-query', () => ({ findVisibleConversion: mocks.visible, interactionLabel: () => 'Anúncio' }))

import { getConversionEvidence, saveConversionEvidence } from '@/features/marketing/conversions/services/conversion-evidence'

/** Comprovação do canal (ZC-100): mensagem entre o anúncio e o resultado, e autorização relida ao gravar. */

const [companyId, contactId, conversationId, numberId, messageId, interactionId, consentId] = Array.from({ length: 7 }, () => new Types.ObjectId())
const clickedAt = new Date('2026-12-28T10:00:00Z')
const soldAt = new Date('2026-12-28T15:00:00Z')
const interaction = { _id: interactionId, consentId, ocorridaEm: clickedAt }
const ctx = { companyId: String(companyId), auth: { userId: 'u1', authId: 'a1' }, can: () => true } as never
const input = { canal: 'whatsapp' as const, conversationId: String(conversationId), messageId: String(messageId), interactionId: String(interactionId) }
const save = () => saveConversionEvidence(ctx, 'l1', 'v1', input, new Date('2026-12-31T12:00:00Z'))
/** A mensagem existe com este horário e o banco aplica o intervalo pedido. */
const messageAt = (sentAt: Date) => mocks.message.mockImplementation(({ enviadaEm }: { enviadaEm: { $gte: Date; $lte?: Date } }) => (sentAt >= enviadaEm.$gte && (!enviadaEm.$lte || sentAt <= enviadaEm.$lte) ? { _id: messageId } : null))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.interaction.mockReset().mockResolvedValue(interaction)
  mocks.consent.mockReset().mockResolvedValue({ matchedCount: 1 })
  mocks.interactions = [interaction]
  mocks.conversations = [{ _id: conversationId, whatsappNumberId: numberId, ultimaInteracaoClienteEm: null }]
  mocks.visible.mockResolvedValue({ lead: { _id: new Types.ObjectId() }, conversion: { _id: new Types.ObjectId(), companyId, revisao: 1, vigente: true, acontecimento: 'venda', ocorridaEm: soldAt } })
  messageAt(new Date('2026-12-28T14:00:00Z'))
})

describe('mensagem que comprova', () => {
  it('entre o anúncio e o resultado é aceita, inclusive no mesmo instante', async () => {
    await save()
    messageAt(soldAt)
    await save()
    expect(mocks.save).toHaveBeenCalledTimes(2)
    expect(mocks.save.mock.calls[0]![1].$set).toMatchObject({ messageId, interactionId, conversationId })
  })

  it('posterior ao resultado é recusada e nem é oferecida', async () => {
    messageAt(new Date('2026-12-29T09:00:00Z'))
    await expect(save()).rejects.toMatchObject({ status: 422, code: 'EVIDENCE_MESSAGE' })
    expect(mocks.save).not.toHaveBeenCalled()
    await getConversionEvidence(ctx, 'l1', 'v1', String(conversationId))
    expect(mocks.listed.mock.calls[0]![0]).toMatchObject({ companyId, direcao: 'entrada', enviadaEm: { $gte: clickedAt, $lte: soldAt } })
  })
})

describe('mudança enquanto a pessoa confirma', () => {
  const conflict = { status: 409, code: 'EVIDENCE_CONFLICT' }

  it('interação bloqueada pela revogação antes da gravação não deixa referências', async () => {
    mocks.interaction.mockResolvedValueOnce(interaction).mockResolvedValueOnce(null)
    await expect(save()).rejects.toMatchObject(conflict)
    expect([mocks.save, mocks.wake, mocks.audit].map((mock) => mock.mock.calls.length)).toEqual([0, 0, 0])
  })

  it('autorização encerrada também impede, e a gravação disputa com a revogação', async () => {
    mocks.consent.mockResolvedValue({ matchedCount: 0 })
    await expect(save()).rejects.toMatchObject(conflict)
    expect(mocks.consent.mock.calls[0]!.slice(0, 2)).toEqual([{ _id: consentId, companyId, estado: 'autorizada', conflitoEm: null }, { $inc: { usos: 1 } }])
    expect(mocks.save).not.toHaveBeenCalled()
  })
})
