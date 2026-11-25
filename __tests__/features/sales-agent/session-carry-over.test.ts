import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  sessions: null as unknown as ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>,
  created: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/db/models/AgentSession', () => ({
  AgentSession: {
    findOne: (filter: Record<string, unknown>) => mocks.sessions.findOne(filter),
    create: async (doc: Record<string, unknown>) => {
      mocks.created.push(doc)
      return { toObject: () => ({ _id: 'novo', ...doc }) }
    },
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { updateOne: vi.fn(), findById: () => ({ lean: async () => null }) } }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishConversationUpdated: vi.fn(), publishToConversation: vi.fn(), recordConversationEvent: vi.fn() }))
vi.mock('@/features/sales-agent/services/context-service', () => ({ segmentFor: async () => 'recorrente', openLeadFor: vi.fn() }))

import { openSession } from '@/features/sales-agent/services/session-service'
import { memoryCollection } from '../../helpers/mongo-memory'
import type { IConversation } from '@/lib/db/models/Conversation'

const RESET = new Date('2026-11-24T12:00:00Z')
const conversation = (over: Partial<IConversation> = {}) =>
  ({ _id: 'conv-a', companyId: 'co', contactId: 'ct', clientId: null, filialId: null, ...over }) as unknown as IConversation

beforeEach(() => {
  mocks.created = []
  // Sessão do mesmo contato em OUTRO número, anterior ao reset.
  mocks.sessions = memoryCollection([
    { _id: 's-b', companyId: 'co', contactId: 'ct', conversationId: 'conv-b', iniciadoEm: new Date('2026-11-20T12:00:00Z'), apresentado: true, qualificacao: [{ pergunta: 'cidade', resposta: 'Recife' }], considerados: ['p1'], ferramentas: [] },
  ])
})

describe('openSession — herança limitada por herancaDesde (ZC-42 v2)', () => {
  it('sem herancaDesde: herda a última sessão do contato, mesmo de outro número', async () => {
    await openSession(conversation(), { agentName: 'Agente', leadId: null, controlPercent: 0 })
    expect(mocks.created[0]).toMatchObject({ apresentado: true, considerados: ['p1'] })
  })

  it('com herancaDesde (reset que apagou as memórias): não herda sessões anteriores ao reset', async () => {
    await openSession(conversation({ herancaDesde: RESET }), { agentName: 'Agente', leadId: null, controlPercent: 0 })
    expect(mocks.created[0]).toMatchObject({ apresentado: false, qualificacao: [], considerados: [], ferramentas: [] })
  })

  it('com herancaDesde: sessão iniciada depois do reset continua sendo herdada', async () => {
    mocks.sessions.docs.push({ _id: 's-c', companyId: 'co', contactId: 'ct', conversationId: 'conv-b', iniciadoEm: new Date('2026-11-24T13:00:00Z'), apresentado: true, qualificacao: [], considerados: ['p2'], ferramentas: [] })
    await openSession(conversation({ herancaDesde: RESET }), { agentName: 'Agente', leadId: null, controlPercent: 0 })
    expect(mocks.created[0]).toMatchObject({ apresentado: true, considerados: ['p2'] })
  })
})
