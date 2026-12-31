import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const CONVERSATION = '64b0000000000000000000c1'
const mocks = vi.hoisted(() => ({ messageUpdate: vi.fn(), contact: vi.fn(), signals: vi.fn(), receiptUpdate: vi.fn(), contactUpdate: vi.fn() }))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (run: (session: unknown) => unknown) => run(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => ({ lean: async () => [{ _id: CONVERSATION }] }) } }))
vi.mock('@/lib/db/models/MarketingConsent', () => ({ MarketingConsent: {} }))
vi.mock('@/lib/db/models/MarketingEvidence', () => ({ MarketingEvidence: { deleteMany: async () => ({ deletedCount: 1 }) } }))
vi.mock('@/lib/db/models/MarketingWebConversionEvidence', () => ({ MarketingWebConversionEvidence: { deleteMany: mocks.signals } }))
vi.mock('@/lib/db/models/MarketingInteraction', () => ({ MarketingInteraction: { distinct: async () => [], deleteMany: async () => ({ deletedCount: 2 }) } }))
vi.mock('@/lib/db/models/MarketingWhatsAppReference', () => ({ MarketingWhatsAppReference: { deleteMany: async () => ({ deletedCount: 0 }) } }))
vi.mock('@/lib/db/models/MarketingMetaReceipt', () => ({ MarketingMetaReceipt: { updateMany: mocks.receiptUpdate } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { updateOne: mocks.contactUpdate } }))
vi.mock('@/lib/db/models/Message', () => ({ Message: { updateMany: mocks.messageUpdate } }))
vi.mock('@/features/marketing/services/access', () => ({ assertMarketing: vi.fn(), findMarketingContact: mocks.contact }))
vi.mock('@/features/marketing/services/consent-service', () => ({ endAuthorizations: vi.fn(), publishContactLeads: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/conversion-privacy', () => ({ countContactConversions: vi.fn(), eraseConversions: async () => 3 }))
vi.mock('@/features/marketing/services/journey-query', () => ({ refreshLeadOrigin: vi.fn(), toInteractionDto: vi.fn(), visibleInteractions: vi.fn() }))
vi.mock('@/features/marketing/services/policy-service', () => ({ getRetentionPolicy: vi.fn() }))

import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'

const COMPANY = '64b000000000000000000001'
const ctx = { companyId: COMPANY, auth: { userId: 'u', authId: 'a' } } as never

beforeEach(() => {
  vi.clearAllMocks()
  mocks.contact.mockResolvedValue({ _id: new Types.ObjectId() })
  mocks.signals.mockResolvedValue({ deletedCount: 0 })
})

describe('eraseContactMarketing', () => {
  it('limpa título, classificação e evidência também das mensagens já concluídas, só na empresa', async () => {
    expect(await eraseContactMarketing(ctx, 'c')).toEqual({ interacoes: 2, evidencias: 1, conversoes: 3 })
    const [filter, update] = mocks.messageUpdate.mock.calls.find(([, change]) => '$set' in (change as object))!
    expect(filter).toMatchObject({ companyId: new Types.ObjectId(COMPANY), conversationId: { $in: [CONVERSATION] }, 'marketing.estado': { $exists: true } })
    expect(update).toEqual({ $set: { 'marketing.origem': null, 'marketing.evidencia': null, 'marketing.referencia': null } })
  })

  it('apaga também os sinais dos envios do site e os soma às evidências', async () => {
    const _id = new Types.ObjectId()
    mocks.contact.mockResolvedValue({ _id })
    mocks.signals.mockResolvedValue({ deletedCount: 2 })
    expect(await eraseContactMarketing(ctx, 'c')).toMatchObject({ evidencias: 3 })
    expect(mocks.signals.mock.calls[0]![0]).toEqual({ companyId: new Types.ObjectId(COMPANY), contactId: _id })
  })

  it('encerra a associação pendente dos formulários e marca a eliminação no contato (ZC-96)', async () => {
    const contactId = new Types.ObjectId()
    const now = new Date('2026-12-31T12:00:00Z')
    mocks.contact.mockResolvedValue({ _id: contactId })
    await eraseContactMarketing(ctx, 'c', now)
    expect(mocks.receiptUpdate.mock.calls[0].slice(0, 2)).toMatchObject([{ companyId: new Types.ObjectId(COMPANY), contactId }, { $set: { origemPendente: false, leadgenId: null } }])
    expect(mocks.contactUpdate.mock.calls[0].slice(0, 2)).toEqual([{ _id: contactId, companyId: new Types.ObjectId(COMPANY) }, { $set: { marketingEliminadoEm: now } }])
  })
})
