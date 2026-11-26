import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/**
 * ZC-51: "Parar de responder quando uma pessoa responder" com a regra da carteira REAL (`evaluateConversationOwner` →
 * `decideConversationOwner` → `resolveConversationOwner`). Só os modelos e a elegibilidade do vendedor são dublês: o
 * destino (vendedor, Bolsão com o motivo, "Não identificado") sai da regra de verdade.
 */

type Doc = Record<string, unknown>

const state = vi.hoisted(() => ({
  conversation: null as Record<string, unknown> | null,
  session: null as Record<string, unknown> | null,
  client: null as Record<string, unknown> | null,
  situacao: 'ativo',
  eligible: true,
  audits: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
}))

const applySet = (doc: Doc, set: Doc) => {
  for (const [path, value] of Object.entries(set)) {
    const keys = path.split('.')
    let target = doc
    for (const key of keys.slice(0, -1)) target = (target[key] ??= {}) as Doc
    target[keys.at(-1)!] = value
  }
}
const copy = (doc: Doc | null) => (doc ? { ...doc, agente: doc.agente ? { ...(doc.agente as Doc) } : doc.agente } : null)
const matches = (doc: Doc, filter: Doc) => !('responsavelId' in filter) || (filter.responsavelId === null ? !doc.responsavelId : true)

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: async (entry: Record<string, unknown>) => { state.audits.push(entry) } }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOne: () => ({ lean: async () => copy(state.conversation) }),
    findById: () => ({ lean: async () => copy(state.conversation) }),
    updateOne: async (filter: Doc, update: { $set: Doc }) => {
      if (state.conversation && matches(state.conversation, filter)) applySet(state.conversation, update.$set)
      return { modifiedCount: 1 }
    },
    findOneAndUpdate: (filter: Doc, update: { $set: Doc }) => ({
      lean: async () => {
        if (!state.conversation || !matches(state.conversation, filter)) return null
        applySet(state.conversation, update.$set)
        return copy(state.conversation)
      },
    }),
  },
}))
vi.mock('@/lib/db/models/AgentSession', () => ({
  AgentSession: {
    findOne: () => ({ sort: () => ({ lean: async () => state.session }) }),
    updateOne: async () => ({ modifiedCount: 1 }),
    findOneAndUpdate: (_filter: unknown, update: { $set: Doc }) => ({ lean: async () => (state.session ? { ...state.session, ...update.$set } : null) }),
  },
}))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => ({ select: () => ({ lean: async () => state.client }) }) } }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: async () => ({}), clientPurchaseStatus: () => ({ status: state.situacao }) }))
vi.mock('@/features/conversations/services/seller-eligibility', () => ({ isEligibleSeller: async () => state.eligible }))
vi.mock('@/features/portfolios/services/effective-seller', () => ({ coverageProvisorioFor: async () => null }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishToConversation: vi.fn(),
  publishConversationUpdated: vi.fn(),
  publishConversationOwnership: vi.fn(),
  recordConversationEvent: async (event: Record<string, unknown>) => { state.events.push(event) },
}))
vi.mock('@/features/sales-agent/services/settings-service', () => ({
  loadSalesAgentSettings: async () => ({ ativo: true, config: { assuntos: { pararAoResponder: true } }, updatedAt: null }),
  salesAgentAiAvailability: async () => ({ available: true }),
}))

import { onPhoneReply } from '@/features/sales-agent/services/session-service'

const COMPANY = String(new Types.ObjectId())
const CONVERSATION = String(new Types.ObjectId())
const SESSION = String(new Types.ObjectId())
const CLIENT = String(new Types.ObjectId())
const SELLER = String(new Types.ObjectId())

beforeEach(() => {
  state.conversation = { _id: CONVERSATION, companyId: COMPANY, clientId: CLIENT, filialId: null, responsavelId: null, bolsaoDesde: null, bolsaoMotivo: null, naoLidas: [], agente: { status: 'atendendo', sessionId: SESSION } }
  state.session = { _id: SESSION, companyId: COMPANY, conversationId: CONVERSATION, status: 'ativo', segmento: 'ativo', grupo: 'jogadas', qualificacao: [], escolhidos: [], jogadas: [], perfilIndisponivel: false, clientId: CLIENT }
  state.client = { _id: CLIENT, filialId: null, vendedorId: SELLER, ultimaCompraEm: new Date() }
  state.situacao = 'ativo'
  state.eligible = true
  state.audits = []
  state.events = []
})

describe('resposta pelo celular com o switch ligado — destino pela regra da carteira real', () => {
  it('cliente identificado com vendedor elegível: a conversa fica com o vendedor, com o selo da passagem', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, null)
    expect(String(state.conversation!.responsavelId)).toBe(String(SELLER))
    expect(state.conversation!.bolsaoDesde).toBeNull()
    expect(state.conversation!.agente).toMatchObject({ status: 'passada', motivo: 'Respondida pelo celular' })
    expect(state.events).toContainEqual(expect.objectContaining({ tipo: 'atribuida_auto', dados: expect.objectContaining({ motivo: 'carteira', origem: 'agente' }) }))
    expect(state.audits).toContainEqual(expect.objectContaining({ userId: 'agente-vendedor', depois: expect.objectContaining({ destino: 'vendedor', vendedorId: String(SELLER) }) }))
  })

  it('contato sem cliente vinculado: Bolsão "Não identificado"', async () => {
    state.conversation = { ...state.conversation!, clientId: null }
    state.client = null
    await onPhoneReply(COMPANY, CONVERSATION, null)
    expect(state.conversation!.responsavelId).toBeNull()
    expect(state.conversation!.bolsaoMotivo).toBe('nao_identificado')
    expect(state.audits).toContainEqual(expect.objectContaining({ depois: expect.objectContaining({ destino: 'bolsao', bolsaoMotivo: 'nao_identificado' }) }))
  })

  it('cliente sem vendedor: Bolsão "sem_vendedor"', async () => {
    state.client = { ...state.client!, vendedorId: null }
    await onPhoneReply(COMPANY, CONVERSATION, null)
    expect(state.conversation!.bolsaoMotivo).toBe('sem_vendedor')
  })

  it('vendedor da carteira não elegível: Bolsão "vendedor_inelegivel"', async () => {
    state.eligible = false
    await onPhoneReply(COMPANY, CONVERSATION, null)
    expect(state.conversation!.responsavelId).toBeNull()
    expect(state.conversation!.bolsaoMotivo).toBe('vendedor_inelegivel')
  })

  it('devolvida ao agente, esperando o cliente: a marca entra antes e a regra age (vendedor)', async () => {
    state.session = null
    state.conversation = { ...state.conversation!, agente: { status: 'atendendo', sessionId: null } }
    await onPhoneReply(COMPANY, CONVERSATION, null)
    expect(String(state.conversation!.responsavelId)).toBe(String(SELLER))
    expect(state.conversation!.agente).toMatchObject({ status: 'passada' })
  })
})
