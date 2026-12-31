import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  message: null as Record<string, unknown> | null,
  consent: null as Record<string, unknown> | null,
  /** Roda logo depois de a autorização ser lida: o ponto em que a eliminação concorrente conclui. */
  afterConsentRead: vi.fn(),
  transaction: vi.fn(),
  lead: null as Record<string, unknown> | null,
  leadFind: vi.fn(),
  leadUpdate: vi.fn(),
  consentUpdate: vi.fn(),
  interactionUpsert: vi.fn(),
  evidenceUpsert: vi.fn(),
  refresh: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: async () => value }
  return query
}
const SESSION = { id: 'sessao' }
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: mocks.transaction }))
vi.mock('@/lib/db/models/Message', () => ({ Message: { findOne: () => chain(mocks.message) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { findOne: (...a: unknown[]) => { mocks.leadFind(...a); return chain(mocks.lead) }, updateOne: mocks.leadUpdate } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { findOne: () => chain({ contactId: CONTACT, whatsappNumberId: null }) } }))
vi.mock('@/lib/db/models/MarketingConsent', () => ({
  MarketingConsent: { updateOne: mocks.consentUpdate },
}))
vi.mock('@/lib/db/models/MarketingInteraction', () => ({ MarketingInteraction: { findOneAndUpdate: (...a: unknown[]) => { mocks.interactionUpsert(...a); return chain({ _id: new Types.ObjectId() }) } } }))
vi.mock('@/lib/db/models/MarketingEvidence', () => ({ MarketingEvidence: { updateOne: mocks.evidenceUpsert } }))
vi.mock('@/features/marketing/services/events', () => ({ publishLeadOrigin: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', () => ({ isCollectionEnabled: async () => true }))
vi.mock('@/features/marketing/services/journey-query', () => ({ refreshLeadOrigin: mocks.refresh }))
vi.mock('@/features/marketing/services/consent-service', () => ({
  loadConsents: async () => {
    const read = mocks.consent ? [{ ...mocks.consent }] : []
    await mocks.afterConsentRead()
    return read
  },
}))
vi.mock('@/features/marketing/services/policy-service', async () => {
  const { FACTORY_POLICY } = await import('@/features/marketing/utils/expiration')
  return { getRetentionPolicy: async () => FACTORY_POLICY }
})

import { associateOrigin } from '@/features/marketing/services/attribution-service'

const CONTACT = new Types.ObjectId()
const COMPANY = new Types.ObjectId()
const ID = new Types.ObjectId()
const NOW = new Date('2026-12-10T12:00:00Z')
const marketing = () => ({ estado: 'pendente' as const, resolvida: true, leadId: new Types.ObjectId(), criado: true, origem: { classificacao: 'anuncio_whatsapp' as const, titulo: 'Promo de verão', registravel: true }, evidencia: { v: 1 } as never, tentativas: 0 })
const input = (value = marketing()) => ({ _id: ID, companyId: COMPANY, conversationId: new Types.ObjectId(), whatsappNumberId: null, enviadaEm: NOW, recebidaEm: NOW, marketing: value })

/** O que a eliminação confirmada deixa no banco. */
const erase = () => {
  mocks.consent = { ...mocks.consent, estado: 'revogada' }
  mocks.message = { ...mocks.message, marketing: { ...marketing(), origem: null, evidencia: null } }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.afterConsentRead.mockReset()
  mocks.transaction.mockImplementation((run: (session: unknown) => unknown) => run(SESSION))
  mocks.consentUpdate.mockImplementation(async (filter: { estado: string }) => ({ matchedCount: mocks.consent?.estado === filter.estado ? 1 : 0 }))
  mocks.leadUpdate.mockResolvedValue({ modifiedCount: 1 })
  mocks.refresh.mockResolvedValue(null)
  mocks.lead = { _id: new Types.ObjectId(), companyId: COMPANY, contactId: CONTACT, clientId: null, mensagemOrigemId: ID }
  mocks.message = { conversationId: new Types.ObjectId(), marketing: marketing() }
  mocks.consent = { _id: new Types.ObjectId(), estado: 'autorizada', manifestadaEm: new Date('2026-12-01T12:00:00Z'), registradaEm: new Date('2026-12-01T12:00:00Z'), validaAte: new Date('2027-12-01T12:00:00Z'), politicaVersao: 0, herdada: false, conflitoEm: null }
})

describe('associateOrigin', () => {
  it('com autorização válida grava interação, evidência e resumo na mesma transação', async () => {
    expect(await associateOrigin(input(), NOW)).toBe('anuncio_whatsapp')
    expect(mocks.interactionUpsert.mock.calls[0]![2]).toMatchObject({ upsert: true, session: SESSION })
    expect(mocks.evidenceUpsert.mock.calls[0]![2]).toMatchObject({ upsert: true, session: SESSION })
    expect(mocks.refresh).toHaveBeenCalledWith(String(COMPANY), mocks.lead!._id, expect.objectContaining({ session: SESSION }))
  })

  it('muda a autorização na mesma sessão, antes de gravar a interação: é o que força a disputa com a eliminação', async () => {
    await associateOrigin(input(), NOW)
    expect(mocks.consentUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.consentUpdate).toHaveBeenCalledWith(expect.objectContaining({ _id: mocks.consent!._id, companyId: COMPANY, estado: 'autorizada' }), { $inc: { usos: 1 } }, { session: SESSION })
    expect(mocks.consentUpdate.mock.invocationCallOrder[0]).toBeLessThan(mocks.interactionUpsert.mock.invocationCallOrder[0]!)
  })

  it('vínculo com lead já mesclado: busca também quem o absorveu e grava a interação nele', async () => {
    const removed = new Types.ObjectId()
    mocks.lead = { ...mocks.lead, mensagemOrigemId: undefined, leadsAbsorvidos: [removed] }
    mocks.message = { conversationId: new Types.ObjectId(), marketing: { ...marketing(), leadId: removed } }
    await associateOrigin(input({ ...marketing(), leadId: removed }), NOW)
    expect(mocks.leadFind).toHaveBeenCalledTimes(2)
    for (const [filter] of mocks.leadFind.mock.calls) expect(filter).toEqual({ companyId: COMPANY, $or: [{ _id: removed }, { leadsAbsorvidos: removed }] })
    const update = mocks.interactionUpsert.mock.calls[0]![1]
    expect(update.$set.leadId).toBe(mocks.lead!._id)
    expect(update.$setOnInsert.natureza).toBe('posterior')
  })

  it('eliminação entre a leitura da autorização e a gravação: nada publicitário é gravado', async () => {
    mocks.afterConsentRead.mockImplementation(erase)
    await associateOrigin(input(), NOW)
    expect(mocks.interactionUpsert).not.toHaveBeenCalled()
    expect(mocks.evidenceUpsert).not.toHaveBeenCalled()
    expect(JSON.stringify(mocks.leadUpdate.mock.calls)).not.toMatch(/Promo|anuncio_whatsapp/)
  })

  it('transação repetida pela disputa relê a mensagem já eliminada, sem usar a cópia em memória', async () => {
    mocks.transaction.mockImplementation((run: (session: unknown) => unknown) => {
      erase()
      return run(SESSION)
    })
    expect(await associateOrigin(input(), NOW)).toBe('desconhecida')
    expect(mocks.interactionUpsert).not.toHaveBeenCalled()
    expect(mocks.evidenceUpsert).not.toHaveBeenCalled()
  })
})
