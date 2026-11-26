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
  pararAoResponder: false,
  agentOn: true,
  ownerFails: false,
  evaluated: [] as unknown[],
  /** Efeito da regra da carteira na conversa (vendedor ou Bolsão). */
  ownerEffect: null as Record<string, unknown> | null,
  events: [] as Array<Record<string, unknown>>,
  updatesAtEvaluate: -1,
  audits: [] as Array<Record<string, unknown>>,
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
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishToConversation: vi.fn(),
  publishConversationUpdated: vi.fn(),
  recordConversationEvent: async (event: Record<string, unknown>) => { mocks.events.push(event) },
}))
vi.mock('@/features/sales-agent/services/settings-service', () => ({
  loadSalesAgentSettings: async () => ({ ativo: mocks.agentOn, config: { assuntos: { pararAoResponder: mocks.pararAoResponder } }, updatedAt: null }),
  salesAgentAiAvailability: async () => ({ available: true }),
}))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({
  evaluateConversationOwner: async (id: unknown, options: unknown) => {
    mocks.evaluated.push([id, options])
    mocks.updatesAtEvaluate = mocks.convUpdates.length
    if (mocks.ownerFails) throw new Error('banco fora')
    if (mocks.ownerEffect) mocks.conversation = { ...mocks.conversation!, ...mocks.ownerEffect }
    return mocks.ownerEffect?.responsavelId ? 'atribuida' : 'bolsao'
  },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: async (entry: Record<string, unknown>) => { mocks.audits.push(entry) } }))

import { onPhoneReply } from '@/features/sales-agent/services/session-service'
import { agentEligibility } from '@/features/sales-agent/utils/rules'

const COMPANY = String(new Types.ObjectId())
const CONVERSATION = new Types.ObjectId()
const SESSION = new Types.ObjectId()
const NOW = new Date('2026-11-25T12:00:00Z')

beforeEach(() => {
  mocks.conversation = { _id: CONVERSATION, companyId: COMPANY, responsavelId: null, agente: { status: 'atendendo', sessionId: SESSION } }
  mocks.session = { _id: SESSION, companyId: COMPANY, conversationId: CONVERSATION, status: 'ativo', segmento: 'ativo', grupo: 'jogadas', qualificacao: [], escolhidos: [], jogadas: [], perfilIndisponivel: false, clientId: null }
  mocks.convUpdates = []
  mocks.sessionUpdates = []
  mocks.ended = []
  mocks.pararAoResponder = false
  mocks.agentOn = true
  mocks.ownerFails = false
  mocks.evaluated = []
  mocks.ownerEffect = null
  mocks.events = []
  mocks.audits = []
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

  it('switch desligado e sem regra (Meta): nada muda', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, null, NOW)
    expect([mocks.ended, mocks.convUpdates, mocks.sessionUpdates, mocks.evaluated]).toEqual([[], [], [], []])
  })

  it('switch desligado: "Passar ao vendedor" não roda a regra da carteira', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect(mocks.evaluated).toEqual([])
  })

  it('agente pausado não responde até o fim da pausa', () => {
    const base = { agentOn: true, aiAvailable: true, optOut: false, responsavelId: null, leadStage: 'lead', agentStatus: 'atendendo' as const, now: NOW }
    expect(agentEligibility({ ...base, pausedUntil: new Date('2026-11-25T12:10:00Z') })).toEqual({ eligible: false, reason: 'pausado' })
    expect(agentEligibility({ ...base, pausedUntil: new Date('2026-11-25T11:59:00Z') })).toEqual({ eligible: true })
  })
})

/** ZC-51: "Parar de responder quando uma pessoa responder" (empresa) — agente para e a conversa segue a regra da carteira. */
describe('resposta pelo celular com o switch da empresa ligado', () => {
  beforeEach(() => {
    mocks.pararAoResponder = true
  })

  it('cliente identificado com vendedor elegível: encerra com Resumo e a conversa fica com o vendedor', async () => {
    const seller = new Types.ObjectId()
    mocks.conversation = { ...mocks.conversation!, clientId: new Types.ObjectId() }
    mocks.ownerEffect = { responsavelId: seller }
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect(mocks.ended).toEqual([expect.objectContaining({ status: 'passado', encerramento: 'passagem', 'turno.token': null })])
    expect(mocks.events).toContainEqual(expect.objectContaining({ tipo: 'agente_resumo', dados: expect.objectContaining({ motivo: 'Respondida pelo celular' }) }))
    expect(mocks.evaluated).toEqual([[CONVERSATION, { origem: 'agente' }]])
    expect(mocks.audits).toEqual([expect.objectContaining({ acao: 'ATRIBUIR', depois: expect.objectContaining({ destino: 'vendedor', vendedorId: String(seller), motivo: 'Respondida pelo celular' }) })])
  })

  it('contato não identificado: vai ao Bolsão como "Não identificado"', async () => {
    mocks.ownerEffect = { bolsaoDesde: NOW, bolsaoMotivo: 'nao_identificado' }
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect(mocks.evaluated).toHaveLength(1)
    expect(mocks.audits[0]!.depois).toEqual(expect.objectContaining({ destino: 'bolsao', bolsaoMotivo: 'nao_identificado' }))
  })

  it('cliente sem vendedor: Bolsão com o motivo dele, sem ficar aguardando vendedor', async () => {
    mocks.conversation = { ...mocks.conversation!, clientId: new Types.ObjectId() }
    mocks.ownerEffect = { bolsaoDesde: NOW, bolsaoMotivo: 'sem_vendedor' }
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect(mocks.audits[0]!.depois).toEqual(expect.objectContaining({ destino: 'bolsao', bolsaoMotivo: 'sem_vendedor' }))
  })

  it('substitui a regra da instância: com "Pausar só o turno" o atendimento também encerra e passa', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'pausar_turno', minutos: 30 }, NOW)
    expect(mocks.ended).toHaveLength(1)
    expect(mocks.evaluated).toHaveLength(1)
  })

  it('vale sem regra de instância (eco da Meta)', async () => {
    await onPhoneReply(COMPANY, CONVERSATION, null, NOW)
    expect(mocks.ended).toHaveLength(1)
    expect(mocks.evaluated).toHaveLength(1)
  })

  it('devolvida ao agente (sem atendimento aberto): marca a conversa como passada ANTES de aplicar a regra da carteira', async () => {
    mocks.session = null
    mocks.conversation = { ...mocks.conversation!, agente: { status: 'atendendo', sessionId: null } }
    await onPhoneReply(COMPANY, CONVERSATION, null, NOW)
    expect(mocks.convUpdates[0]![1]).toEqual({ $set: { agente: { status: 'passada', sessionId: null, motivo: 'Respondida pelo celular', desde: NOW } } })
    expect(mocks.evaluated).toHaveLength(1)
    expect(mocks.updatesAtEvaluate).toBe(1)
  })

  it('conversa com responsável não muda', async () => {
    mocks.conversation = { ...mocks.conversation!, responsavelId: new Types.ObjectId() }
    await onPhoneReply(COMPANY, CONVERSATION, null, NOW)
    expect([mocks.ended, mocks.convUpdates, mocks.evaluated, mocks.audits]).toEqual([[], [], [], []])
  })

  it('agente desligado (switch salvo ligado): só registra — sem selo, regra da carteira nem auditoria do agente', async () => {
    mocks.agentOn = false
    mocks.session = null
    mocks.conversation = { ...mocks.conversation!, agente: null }
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect([mocks.ended, mocks.convUpdates, mocks.evaluated, mocks.audits]).toEqual([[], [], [], []])
  })

  it('conversa sem o agente (na fila ou no Bolsão): só registra, e a regra da instância também não age', async () => {
    mocks.session = null
    mocks.conversation = { ...mocks.conversation!, agente: null, bolsaoDesde: NOW, bolsaoMotivo: 'sem_vendedor' }
    await onPhoneReply(COMPANY, CONVERSATION, { modo: 'passar_vendedor', minutos: 30 }, NOW)
    expect([mocks.ended, mocks.convUpdates, mocks.evaluated, mocks.audits]).toEqual([[], [], [], []])
  })

  it('conversa já passada pelo agente: não repete a passagem', async () => {
    mocks.session = null
    mocks.conversation = { ...mocks.conversation!, agente: { status: 'passada', sessionId: null } }
    await onPhoneReply(COMPANY, CONVERSATION, null, NOW)
    expect([mocks.convUpdates, mocks.evaluated, mocks.audits]).toEqual([[], [], []])
  })

  it('falha da regra da carteira: auditoria e log dizem "sem destino", nunca Bolsão', async () => {
    mocks.ownerFails = true
    await onPhoneReply(COMPANY, CONVERSATION, null, NOW)
    expect(mocks.ended).toHaveLength(1)
    expect(mocks.audits[0]!.depois).toEqual(expect.objectContaining({ destino: 'sem_destino', bolsaoMotivo: null, falhaRegra: true }))
  })
})
