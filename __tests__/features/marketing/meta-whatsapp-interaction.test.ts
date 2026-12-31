import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ interaction: null as Record<string, unknown> | null, evidence: null as Record<string, unknown> | null, where: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (value: string) => value }))
vi.mock('@/lib/db/models/MarketingInteraction', () => ({ MarketingInteraction: { findOne: (where: unknown) => { mocks.where(where); return { lean: async () => mocks.interaction } } } }))
vi.mock('@/lib/db/models/MarketingEvidence', () => ({ MarketingEvidence: { findOne: () => ({ lean: async () => mocks.evidence }) } }))
vi.mock('@/features/marketing/services/journey-query', () => ({ visibleInteractions: () => [{ bloqueadaEm: null }] }))
vi.mock('@/features/marketing/services/policy-service', () => ({ RETENTION_TARGETS: { retencaoEvidencias: { paths: { marco: 'recebidaEm', venceEm: 'venceEm', versao: 'politicaVersao' } } } }))

import { resolveInteraction } from '@/features/marketing/conversions/destinations/meta-whatsapp/interaction-resolver'
import { FACTORY_POLICY } from '@/features/marketing/utils/expiration'

/** A comprovação aponta a interação (ZC-100): nenhuma é escolhida sozinha, e tudo precisa ser da mesma oportunidade. */

const id = () => new Types.ObjectId()
const [companyId, contactId, conversationId, numberId, interactionId, absorbed] = [id(), id(), id(), id(), id(), id()]
const lead = { _id: id(), leadsAbsorvidos: [absorbed] }
const proof = { companyId, interactionId, conversationId } as never
const resolve = (target: unknown = proof) => resolveInteraction(target as never, lead, contactId, numberId, FACTORY_POLICY, new Date())

beforeEach(() => {
  vi.clearAllMocks()
  mocks.interaction = { _id: interactionId, leadId: lead._id, contactId, conversationId, whatsappNumberId: numberId, classificacao: 'anuncio_whatsapp', natureza: 'posterior', ocorridaEm: new Date() }
  mocks.evidence = { _id: id(), dados: JSON.stringify({ ctwaClid: 'Clique==', sourceId: '900', wabaId: 'w1', phoneNumberId: 'p1' }) }
})

describe('interação comprovada', () => {
  it('usa a apontada, mesmo posterior à aquisição, com o clique original', async () => {
    expect(await resolve()).toMatchObject({ interacao: { corresponde: true }, clique: { estado: 'ok', wabaId: 'w1', phoneNumberId: 'p1', anuncio: true }, ctwaClid: 'Clique==', anuncioId: '900' })
    expect(mocks.where.mock.calls[0]![0]).toMatchObject({ _id: interactionId, companyId })
  })

  it('aceita a do lead absorvido e recusa outro lead, contato, conversa ou número', async () => {
    const base = mocks.interaction!
    mocks.interaction = { ...base, leadId: absorbed }
    expect((await resolve()).interacao!.corresponde).toBe(true)
    for (const field of ['leadId', 'contactId', 'conversationId', 'whatsappNumberId']) {
      mocks.interaction = { ...base, [field]: id() }
      expect((await resolve()).interacao!.corresponde, field).toBe(false)
    }
  })

  it('sem o clique, com a evidência vencida ou ilegível, nada o substitui', async () => {
    mocks.evidence = { _id: id(), dados: JSON.stringify({ sourceId: 'anuncio-1' }) }
    expect(await resolve()).toMatchObject({ clique: { estado: 'sem_clique' }, ctwaClid: null })
    mocks.evidence = { _id: id(), dados: 'quebrado' }
    expect(await resolve()).toMatchObject({ clique: { estado: 'indisponivel' }, ctwaClid: null })
    mocks.evidence = null
    expect(await resolve()).toMatchObject({ clique: { estado: 'indisponivel' }, ctwaClid: null })
  })

  it('sem interação apontada, não procura nenhuma', async () => {
    expect(await resolve({ companyId, conversationId, interactionId: null })).toMatchObject({ interacao: null, ctwaClid: null })
    expect(mocks.where).not.toHaveBeenCalled()
  })
})
