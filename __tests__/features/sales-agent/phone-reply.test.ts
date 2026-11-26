import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/**
 * R4 (dono, 25/11/2026, ZC-47): "Quando alguém responder pelo celular", por instância, padrão "Passar ao vendedor".
 * Cada modo tem o seu efeito; conversa com responsável não muda.
 */

const mocks = vi.hoisted(() => ({
  conversation: null as Record<string, unknown> | null,
  session: null as Record<string, unknown> | null,
  convUpdates: [] as Array<[unknown, unknown]>,
  sessionUpdates: [] as Array<[unknown, unknown]>,
  ended: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOne: () => ({ lean: async () => mocks.conversation }),
    findById: () => ({ lean: async () => mocks.conversation }),
    updateOne: async (filter: unknown, update: unknown) => (mocks.convUpdates.push([filter, update]), { modifiedCount: 1 }),
  },
}))
vi.mock('@/lib/db/models/AgentSession', () => ({
  AgentSession: {
    findOne: () => ({ sort: () => ({ lean: async () => mocks.session }) }),
    updateOne: async (filter: unknown, update: unknown) => (mocks.sessionUpdates.push([filter, update]), { modifiedCount: 1 }),
    findOneAndUpdate: (_filter: unknown, update: { $set: Record<string, unknown> }) => ({ lean: async () => (mocks.ended.push(update.$set), { ...mocks.session, ...update.$set }) }),
  },
}))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: vi.fn(), publishConversationUpdated: vi.fn(), recordConversationEvent: vi.fn() }))

import { onPhoneReply } from '@/features/sales-agent/services/session-service'
import { agentEligibility } from '@/features/sales-agent/utils/rules'

const COMPANY = String(new Types.ObjectId())
const CONVERSATION = new Types.ObjectId()
const SESSION = new Types.ObjectId()
const NOW = new Date('2026-11-25T12:00:00Z')

beforeEach(() => {
  mocks.conversation = { _id: CONVERSATION, companyId: COMPANY, responsavelId: null, agente: { status: 'atendendo', sessionId: SESSION } }
  mocks.session = { _id: SESSION, companyId: COMPANY, conversationId: CONVERSATION, status: 'ativo' }
  mocks.convUpdates = []
  mocks.sessionUpdates = []
  mocks.ended = []
})

describe('resposta pelo celular (R4)', () => {
  it('"Passar ao vendedor": encerra o atendimento como passagem e a conversa fica aguardando vendedor', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect(mocks.ended).toEqual([expect.objectContaining({ status: 'passado', encerramento: 'passagem', 'turno.token': null })])
    expect(mocks.convUpdates).toContainEqual([expect.anything(), { $set: { 'agente.status': 'passada', 'agente.motivo': 'Respondida pelo celular', 'agente.desde': expect.any(Date) } }])
  })

  it('"Passar ao vendedor" sem atendimento aberto: a conversa já fica marcada como passada', async () => {
    mocks.session = null
    mocks.conversation = { ...mocks.conversation!, agente: null }
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect(mocks.convUpdates[0]![1]).toEqual({ $set: { agente: { status: 'passada', sessionId: null, motivo: 'Respondida pelo celular', desde: NOW } } })
  })

  it('"Pausar só o turno": descarta a resposta em preparo e não pausa a conversa', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'pausar_turno', minutos: 30 }, NOW)
    expect(mocks.sessionUpdates).toEqual([[{ _id: SESSION }, { $set: { 'turno.token': null } }]])
    expect(mocks.ended).toEqual([])
    expect(mocks.convUpdates).toEqual([])
  })

  it('"Pausar por um tempo": descarta o turno e pausa o agente pelos minutos da instância', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'pausar_tempo', minutos: 45 }, NOW)
    expect(mocks.sessionUpdates).toHaveLength(1)
    expect(mocks.convUpdates).toEqual([[{ _id: CONVERSATION }, { $set: { agentePausadoAte: new Date('2026-11-25T12:45:00Z') } }]])
  })

  it('conversa com responsável não muda', async () => {
    mocks.conversation = { ...mocks.conversation!, responsavelId: new Types.ObjectId() }
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect([mocks.ended, mocks.convUpdates, mocks.sessionUpdates]).toEqual([[], [], []])
  })

  it('agente pausado não responde até o fim da pausa', () => {
    const base = { agentOn: true, aiAvailable: true, optOut: false, responsavelId: null, leadStage: 'lead', agentStatus: 'atendendo' as const, now: NOW }
    expect(agentEligibility({ ...base, pausedUntil: new Date('2026-11-25T12:10:00Z') })).toEqual({ eligible: false, reason: 'pausado' })
    expect(agentEligibility({ ...base, pausedUntil: new Date('2026-11-25T11:59:00Z') })).toEqual({ eligible: true })
  })
})
