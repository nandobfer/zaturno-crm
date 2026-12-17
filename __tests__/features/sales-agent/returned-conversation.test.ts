import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())

const mocks = vi.hoisted(() => ({
  conversation: null as Record<string, unknown> | null,
  findOneAndUpdate: vi.fn(),
  updateOne: vi.fn(),
  returnedList: [] as Array<Record<string, unknown>>,
  sessionCreate: vi.fn(),
  activeSession: null as Record<string, unknown> | null,
  activeSessions: [] as Array<Record<string, unknown>>,
  recordConversationEvent: vi.fn(),
  publishToConversation: vi.fn(),
  evaluate: vi.fn(),
  findScoped: vi.fn(),
  lead: { _id: 'lead1', etapa: 'lead' } as Record<string, unknown> | null,
  findOne: vi.fn((): unknown => null),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOneAndUpdate: (...args: unknown[]) => chain(() => mocks.findOneAndUpdate(...args)),
    findById: () => chain(() => mocks.conversation),
    findOne: (filter: Record<string, unknown>) => chain(() => mocks.findOne(filter)),
    updateOne: mocks.updateOne,
    find: () => chain(() => mocks.returnedList),
  },
}))
vi.mock('@/lib/db/models/AgentSession', () => ({
  AgentSession: { findOne: () => chain(() => mocks.activeSession), find: () => chain(() => mocks.activeSessions), create: mocks.sessionCreate, updateOne: vi.fn(), findOneAndUpdate: () => chain(() => null) },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { exists: vi.fn(async () => null), findById: () => chain(() => null) } }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: mocks.findScoped }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ evaluateConversationOwner: mocks.evaluate }))
vi.mock('@/features/conversations/services/contact-opt-out', () => ({ isOptedOut: vi.fn(async () => false) }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: vi.fn(),
  publishToConversation: mocks.publishToConversation,
  recordConversationEvent: mocks.recordConversationEvent,
}))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/sales-agent/services/context-service', () => ({ openLeadFor: vi.fn(async () => mocks.lead), segmentFor: vi.fn(async () => 'prospect') }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({
  loadSalesAgentSettings: vi.fn(async () => ({ ativo: true, config: { geral: { nome: 'Ana' } } })),
  salesAgentAiAvailability: vi.fn(async () => ({ available: true })),
}))

import { closeAllSessionsOnDisable, handToAgentForCampaign, onConversationTaken, releaseCampaignHandover, releaseReturnedConversation, returnToAgent } from '@/features/sales-agent/services/session-service'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx, IDS } from '../../helpers/auth'

const CONV = 'c0000000000000000000000c'
const CAMPAIGN = 'cacacacacacacacacacacaca'
const owned = () => ({ _id: CONV, companyId: IDS.companyA, contactId: 'ct1', clientId: 'cl1', responsavelId: IDS.user, agente: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversation = owned()
  mocks.activeSession = null
  mocks.activeSessions = []
  mocks.returnedList = []
  mocks.lead = { _id: 'lead1', etapa: 'lead' }
  mocks.findScoped.mockResolvedValue(owned())
  mocks.evaluate.mockResolvedValue('bolsao')
  mocks.findOneAndUpdate.mockImplementation((_filter: unknown, update: { $set: Record<string, unknown> }) => ({ ...owned(), ...update.$set }))
})

describe('"Devolver ao agente" (regressão DEF-01)', () => {
  it('a conversa fica na hora com "Agente atendendo", sem atendimento aberto e fora do Bolsão', async () => {
    await returnToAgent(companyCtx(['vendedor']), CONV)
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ _id: CONV, companyId: IDS.companyA })
    expect(update.$set).toMatchObject({ responsavelId: null, bolsaoDesde: null, bolsaoMotivo: null, agente: { status: 'atendendo', sessionId: null, motivo: null } })
    expect(mocks.sessionCreate).not.toHaveBeenCalled()
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'agente_devolvida' }))
  })

  it('conversa fora da empresa ou do escopo: 404, nada é gravado', async () => {
    mocks.findScoped.mockRejectedValue(new DomainError(404, 'Conversa não encontrada'))
    await expect(returnToAgent(companyCtx(['vendedor']), CONV)).rejects.toMatchObject({ status: 404 })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('lead fora de Prospecção/Lead: continua bloqueado como hoje', async () => {
    mocks.lead = { _id: 'lead1', etapa: 'venda_quente' }
    await expect(returnToAgent(companyCtx(['vendedor']), CONV)).rejects.toMatchObject({ status: 409 })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('assumir ou atribuir antes de o cliente escrever tira o selo', async () => {
    await onConversationTaken(IDS.companyA, CONV, IDS.user)
    const [filter, update] = mocks.updateOne.mock.calls[0]!
    expect(filter.$or).toEqual(expect.arrayContaining([{ 'agente.status': 'passada' }, { 'agente.status': 'atendendo', 'agente.sessionId': null }]))
    expect(update).toEqual({ $set: { agente: null } })
  })

  it('deixou de ser do agente antes da mensagem do cliente: a marca sai com a pílula de encerramento', async () => {
    expect(await releaseReturnedConversation(IDS.companyA, CONV, 'etapa')).toBe(true)
    expect(mocks.findOneAndUpdate.mock.calls[0]![0]).toMatchObject({ 'agente.status': 'atendendo', 'agente.sessionId': null })
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'agente_encerrado', dados: expect.objectContaining({ encerramento: 'etapa' }) }))
    mocks.findOneAndUpdate.mockReturnValue(null)
    vi.clearAllMocks()
    expect(await releaseReturnedConversation(IDS.companyA, CONV, 'etapa')).toBe(false)
    expect(mocks.recordConversationEvent).not.toHaveBeenCalled()
  })

  it('ZC-90: envio de campanha "Agente Atendente" marca a conversa sem responsável como a devolvida, fora do Bolsão', async () => {
    const now = new Date('2026-12-17T12:00:00Z')
    expect(await handToAgentForCampaign(IDS.companyA, CONV, CAMPAIGN, now)).toBe(true)
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    // Só sem responsável e sem atendimento aberto (sem marca, passada ou já devolvida).
    expect(filter).toMatchObject({ _id: CONV, companyId: IDS.companyA, responsavelId: null })
    // A devolução manual (espera sem campanha) não é regravada: só a espera de outra campanha é trocada.
    expect(filter.$or).toEqual([{ agente: null }, { 'agente.status': 'passada' }, { 'agente.status': 'atendendo', 'agente.sessionId': null, 'agente.campanhaId': { $ne: null } }])
    expect(update.$set).toMatchObject({ agente: { status: 'atendendo', sessionId: null, motivo: null, desde: now }, bolsaoDesde: null, bolsaoMotivo: null })
    expect(String(update.$set.agente.campanhaId)).toBe(CAMPAIGN)
    expect(mocks.publishToConversation).toHaveBeenCalled()
    mocks.findOneAndUpdate.mockReturnValue(null)
    vi.clearAllMocks()
    expect(await handToAgentForCampaign(IDS.companyA, CONV, CAMPAIGN, now)).toBe(false)
    expect(mocks.publishToConversation).not.toHaveBeenCalled()
  })

  it('ZC-90 F7: devolução manual esperando o cliente fica como está (sem campanha na marca) e segue com o agente', async () => {
    mocks.findOneAndUpdate.mockReturnValue(null)
    mocks.findOne.mockReturnValue({ _id: CONV })
    expect(await handToAgentForCampaign(IDS.companyA, CONV, CAMPAIGN)).toBe(true)
    expect(mocks.findOne).toHaveBeenCalledWith(expect.objectContaining({ responsavelId: null, 'agente.status': 'atendendo', 'agente.sessionId': null, 'agente.campanhaId': null }))
    expect(mocks.publishToConversation).not.toHaveBeenCalled()
  })

  it('ZC-90 F3: só a espera criada por campanha sai no envio de outra campanha (a devolução manual fica)', async () => {
    expect(await releaseCampaignHandover(IDS.companyA, CONV)).toBe(true)
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ _id: CONV, companyId: IDS.companyA, 'agente.status': 'atendendo', 'agente.sessionId': null, 'agente.campanhaId': { $ne: null } })
    expect(update).toEqual({ $set: { agente: null } })
    mocks.findOneAndUpdate.mockReturnValue(null)
    expect(await releaseCampaignHandover(IDS.companyA, CONV)).toBe(false)
  })

  it('desligar o agente libera as devolvidas e aplica a regra da carteira', async () => {
    mocks.returnedList = [{ _id: CONV }]
    expect(await closeAllSessionsOnDisable(IDS.companyA)).toBe(1)
    expect(mocks.evaluate).toHaveBeenCalledWith(CONV, { origem: 'devolucao' })
  })
})
