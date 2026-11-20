import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  client: null as Record<string, unknown> | null,
  status: 'ativo' as string,
  eligible: vi.fn(),
  findOneAndUpdate: vi.fn(),
  updateOne: vi.fn(),
  recordConversationEvent: vi.fn(),
  publishConversationOwnership: vi.fn(),
  publishConversationUpdated: vi.fn(),
  recordAudit: vi.fn(),
  provisorio: null as string | null,
}))

vi.mock('@/features/portfolios/services/effective-seller', () => ({ coverageProvisorioFor: vi.fn(async () => mocks.provisorio) }))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(() => mocks.client) } }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOneAndUpdate: (...args: unknown[]) => chain(() => mocks.findOneAndUpdate(...args)),
    updateOne: mocks.updateOne,
    findById: () => chain(null),
  },
}))
vi.mock('@/features/clients/services/purchase-status-service', () => ({
  getPurchaseRules: vi.fn(async () => ({})),
  clientPurchaseStatus: () => ({ status: mocks.status }),
}))
vi.mock('@/features/conversations/services/seller-eligibility', () => ({ isEligibleSeller: mocks.eligible }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([['777777777777777777777777', 'Ana']])) }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  recordConversationEvent: mocks.recordConversationEvent,
  publishConversationOwnership: mocks.publishConversationOwnership,
  publishConversationUpdated: mocks.publishConversationUpdated,
}))

import { evaluateConversationOwner } from '@/features/conversations/services/conversation-assignment'
import { IDS } from '../../helpers/auth'

const SELLER = '777777777777777777777777'
const RODIZIO = '666666666666666666666666'
const conversation = (over: Record<string, unknown> = {}) => ({
  _id: 'c0000000000000000000000c',
  companyId: IDS.companyA,
  contactId: 'ct1',
  clientId: 'cl1',
  filialId: IDS.branch1,
  responsavelId: null,
  bolsaoDesde: null,
  bolsaoMotivo: null,
  naoLidas: [{ userId: null, total: 2 }],
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.client = { _id: 'cl1', filialId: IDS.branch1, vendedorId: SELLER, ultimaCompraEm: new Date() }
  mocks.status = 'ativo'
  mocks.provisorio = null
  mocks.eligible.mockResolvedValue(true)
  mocks.findOneAndUpdate.mockImplementation((_filter: unknown, update: { $set: Record<string, unknown> }) => ({ ...conversation(), ...update.$set }))
})

describe('atribuição automática pela regra da carteira', () => {
  it('cliente ativo com vendedor elegível: atribui, passa as não lidas, grava pílula, auditoria de sistema e publica', async () => {
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'inbound' })).toBe('atribuida')
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ responsavelId: null })
    expect(String(update.$set.responsavelId)).toBe(SELLER)
    expect(update.$set).toMatchObject({ bolsaoDesde: null, bolsaoMotivo: null })
    expect(mocks.updateOne.mock.calls[0]![1].$set.naoLidas[0].total).toBe(2)
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'atribuida_auto', dados: expect.objectContaining({ responsavelId: SELLER, responsavelNome: 'Ana', motivo: 'carteira' }) }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ userId: 'system', entidade: 'Conversa', acao: 'ATRIBUIR' }))
    expect(mocks.publishConversationOwnership).toHaveBeenCalledWith(expect.anything(), 'conversation-taken', { automatica: true })
  })

  it('cobertura temporária (issue #88): a conversa do cliente do titular vai ao provisório elegível; não elegível, fica com o titular', async () => {
    const ANA = '888888888888888888888888'
    mocks.provisorio = ANA
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'inbound' })).toBe('atribuida')
    expect(String(mocks.findOneAndUpdate.mock.calls[0]![1].$set.responsavelId)).toBe(ANA)

    mocks.findOneAndUpdate.mockClear()
    mocks.eligible.mockImplementation(async (_companyId: string, userId: string) => userId !== ANA)
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'inbound' })).toBe('atribuida')
    expect(String(mocks.findOneAndUpdate.mock.calls[0]![1].$set.responsavelId)).toBe(SELLER)
  })

  it('conversa devolvida ao Agente Vendedor, ainda sem mensagem do cliente, fica com o agente (nem vendedor, nem Bolsão)', async () => {
    const returned = conversation({ agente: { status: 'atendendo', sessionId: null, motivo: null, desde: new Date() } })
    expect(await evaluateConversationOwner(returned as never, { origem: 'campanha', candidatoId: SELLER })).toBe('inalterada')
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.recordConversationEvent).not.toHaveBeenCalled()
  })

  it('cliente inativo fora de campanha vai ao Bolsão (pílula + auditoria) sem consultar a elegibilidade', async () => {
    mocks.status = 'inativo'
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'inbound' })).toBe('bolsao')
    expect(mocks.eligible).not.toHaveBeenCalled()
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$set).toMatchObject({ bolsaoMotivo: 'inativo' })
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'bolsao', dados: { motivo: 'inativo', origem: 'inbound' } }))
    expect(mocks.publishConversationUpdated).toHaveBeenCalledTimes(1)
  })

  it('envio de campanha com cliente inativo (issue #245): vai ao responsável do destinatário elegível', async () => {
    mocks.status = 'inativo'
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'campanha', candidatoId: RODIZIO })).toBe('atribuida')
    expect(mocks.eligible).toHaveBeenCalled()
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$set).toMatchObject({ bolsaoMotivo: null })
  })

  it('reserva vencida (issue #245): a mensagem seguinte do cliente não devolve a conversa ao vendedor', async () => {
    expect(await evaluateConversationOwner(conversation({ bolsaoDesde: new Date(), bolsaoMotivo: 'reserva_vencida' }) as never, { origem: 'inbound' })).toBe('inalterada')
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('reavaliação idempotente: já no Bolsão pelo mesmo motivo não grava nada', async () => {
    mocks.status = 'inativo'
    expect(await evaluateConversationOwner(conversation({ bolsaoDesde: new Date(), bolsaoMotivo: 'inativo' }) as never, { origem: 'inbound' })).toBe('inalterada')
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.recordConversationEvent).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('no Bolsão e o cliente ganhou vendedor elegível: a próxima mensagem atribui ao vendedor', async () => {
    expect(await evaluateConversationOwner(conversation({ bolsaoDesde: new Date(), bolsaoMotivo: 'sem_vendedor' }) as never, { origem: 'inbound' })).toBe('atribuida')
  })

  it('conversa já atribuída não muda; quem assume no meio do caminho vence', async () => {
    expect(await evaluateConversationOwner(conversation({ responsavelId: 'outro' }) as never, { origem: 'campanha' })).toBe('inalterada')
    mocks.findOneAndUpdate.mockReturnValueOnce(null)
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'inbound' })).toBe('inalterada')
    expect(mocks.recordConversationEvent).not.toHaveBeenCalled()
  })

  it('campanha: rodízio elegível recebe; vendedor não elegível ou sem cliente vai ao Bolsão', async () => {
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'campanha', candidatoId: RODIZIO })).toBe('atribuida')
    expect(String(mocks.findOneAndUpdate.mock.calls[0]![1].$set.responsavelId)).toBe(RODIZIO)

    mocks.eligible.mockResolvedValue(false)
    expect(await evaluateConversationOwner(conversation() as never, { origem: 'inbound' })).toBe('bolsao')
    expect(mocks.findOneAndUpdate.mock.calls[1]![1].$set).toMatchObject({ bolsaoMotivo: 'vendedor_inelegivel' })

    mocks.client = null
    expect(await evaluateConversationOwner(conversation({ clientId: null }) as never, { origem: 'inbound' })).toBe('bolsao')
    expect(mocks.findOneAndUpdate.mock.calls[2]![1].$set).toMatchObject({ bolsaoMotivo: 'nao_identificado' })
  })
})
