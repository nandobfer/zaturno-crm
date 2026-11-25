import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  purge: vi.fn(),
  deleteFiles: vi.fn(),
  recordAudit: vi.fn(),
  publishConversationUpdated: vi.fn(),
  publishToConversation: vi.fn(),
  notifyContactMemories: vi.fn(),
  db: {} as Record<string, ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>>,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/storage/s3', () => ({ deleteFiles: mocks.deleteFiles }))
vi.mock('@/lib/db/models/Contact', () => ({ get Contact() { return mocks.db.contacts } }))
vi.mock('@/lib/db/models/Conversation', () => ({ get Conversation() { return mocks.db.conversations } }))
vi.mock('@/lib/db/models/Message', () => ({ get Message() { return mocks.db.messages } }))
vi.mock('@/lib/db/models/ConversationEvent', () => ({ get ConversationEvent() { return mocks.db.events } }))
vi.mock('@/lib/db/models/AgentSession', () => ({ get AgentSession() { return mocks.db.sessions } }))
vi.mock('@/features/sales-agent/services/contact-memory-service', () => ({ purgeContactMemories: mocks.purge }))
vi.mock('@/features/sales-agent/services/contact-memory-notify', () => ({ notifyContactMemories: mocks.notifyContactMemories }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: mocks.publishConversationUpdated,
  publishToConversation: mocks.publishToConversation,
}))

import { resetContactConversation } from '@/features/conversations/services/conversation-reset'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx, IDS } from '../../helpers/auth'
import { memoryCollection } from '../../helpers/mongo-memory'

const CT = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const CT_OTHER = 'c2c2c2c2c2c2c2c2c2c2c2c2'
const CONV1 = 'e1e1e1e1e1e1e1e1e1e1e1e1'
const CONV2 = 'e2e2e2e2e2e2e2e2e2e2e2e2'
const CONV_OTHER = 'e3e3e3e3e3e3e3e3e3e3e3e3'
const JANELA = new Date('2026-11-25T12:00:00Z')
const media = (conversationId: string, name: string) => `companies/${IDS.companyA}/conversations/${conversationId}/${name}`

const conversation = (id: string, contactId: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  companyId: IDS.companyA,
  contactId,
  whatsappNumberId: null,
  filialId: IDS.branch1,
  responsavelId: IDS.user,
  assumidaEm: new Date(),
  bolsaoDesde: null,
  bolsaoMotivo: null,
  reservaCampanha: { userId: IDS.user, campanhaId: 'x', horas: 4, ate: null },
  agente: { status: 'passada', sessionId: 's1', motivo: 'pedido_cotacao', desde: new Date() },
  ultimaInteracaoClienteEm: new Date('2026-11-24T12:00:00Z'),
  janelaExpiraEm: JANELA,
  ultimaMensagemEm: new Date(),
  ultimaMensagemPrevia: 'Oi',
  ultimaMensagemTipo: 'text',
  vez: 'nos',
  primeiraRespostaPendenteDesde: null,
  naoLidas: [{ userId: IDS.user, total: 3 }],
  ultimoOutboundEm: new Date(),
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  // 1ª limpeza encontra 4 memórias; a 2ª (depois de apagar as sessões), nenhuma.
  mocks.purge.mockReset()
  mocks.purge.mockResolvedValue({ memorias: 0, pendencias: 0 })
  mocks.purge.mockResolvedValueOnce({ memorias: 4, pendencias: 1 })
  mocks.deleteFiles.mockResolvedValue(undefined)
  mocks.db = {
    contacts: memoryCollection([
      { _id: CT, companyId: IDS.companyA, nome: 'Helena' },
      { _id: CT_OTHER, companyId: IDS.companyA, nome: 'Outro' },
    ]),
    conversations: memoryCollection([
      conversation(CONV1, CT),
      conversation(CONV2, CT, { whatsappNumberId: 'n2', bolsaoDesde: new Date(), bolsaoMotivo: 'sem_vendedor', responsavelId: null }),
      conversation(CONV_OTHER, CT_OTHER),
    ]),
    messages: memoryCollection([
      { _id: 'm1', companyId: IDS.companyA, conversationId: CONV1, conteudo: { texto: 'Oi' } },
      { _id: 'm2', companyId: IDS.companyA, conversationId: CONV1, conteudo: { midia: { storageKey: media(CONV1, 'foto.jpg') } } },
      // Chave fora da pasta da conversa (ex.: PDF da cotação): não é apagada do storage.
      { _id: 'm3', companyId: IDS.companyA, conversationId: CONV2, conteudo: { midia: { storageKey: `companies/${IDS.companyA}/quotes/q1.pdf` } } },
      { _id: 'm4', companyId: IDS.companyA, conversationId: CONV_OTHER, conteudo: { midia: { storageKey: media(CONV_OTHER, 'doc.pdf') } } },
    ]),
    events: memoryCollection([
      { _id: 'ev1', companyId: IDS.companyA, conversationId: CONV1, tipo: 'agente_memoria' },
      { _id: 'ev2', companyId: IDS.companyA, conversationId: CONV2, tipo: 'assumida' },
      { _id: 'ev3', companyId: IDS.companyA, conversationId: CONV_OTHER, tipo: 'assumida' },
    ]),
    sessions: memoryCollection([
      { _id: 's1', companyId: IDS.companyA, contactId: CT, conversationId: CONV1 },
      { _id: 's2', companyId: IDS.companyA, contactId: CT_OTHER, conversationId: CONV_OTHER },
    ]),
  }
})

describe('resetContactConversation (ZC-42)', () => {
  it('apaga mensagens, pílulas, sessões, memórias e arquivos das conversas do contato e zera o estado (a janela fica)', async () => {
    const result = await resetContactConversation(companyCtx(['admin']), CT)

    expect(result).toEqual({ contatoId: CT, conversas: 2, mensagens: 3, eventos: 2, sessoesAgente: 1, memorias: 4, arquivos: 1 })
    expect(mocks.purge).toHaveBeenCalledTimes(2)
    expect(mocks.purge).toHaveBeenCalledWith(IDS.companyA, CT)
    expect(mocks.db.messages.docs.map((doc) => doc._id)).toEqual(['m4'])
    expect(mocks.db.events.docs.map((doc) => doc._id)).toEqual(['ev3'])
    expect(mocks.db.sessions.docs.map((doc) => doc._id)).toEqual(['s2'])
    expect(mocks.deleteFiles).toHaveBeenCalledWith([media(CONV1, 'foto.jpg')])

    for (const id of [CONV1, CONV2]) {
      const doc = mocks.db.conversations.docs.find((item) => item._id === id)!
      expect(doc).toMatchObject({
        responsavelId: null,
        assumidaEm: null,
        bolsaoDesde: null,
        bolsaoMotivo: null,
        reservaCampanha: null,
        agente: null,
        ultimaMensagemEm: null,
        ultimaMensagemPrevia: '',
        ultimaMensagemTipo: null,
        vez: null,
        naoLidas: [],
        ultimoOutboundEm: null,
        janelaExpiraEm: JANELA,
      })
    }
    // A conversa de outro contato não muda.
    expect(mocks.db.conversations.docs.find((item) => item._id === CONV_OTHER)).toMatchObject({ responsavelId: IDS.user, ultimaMensagemPrevia: 'Oi' })
  })

  it('auditoria com o contato e as quantidades; tempo real nas duas conversas e no painel de memórias', async () => {
    const ctx = companyCtx(['admin'])
    await resetContactConversation(ctx, CT)
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: IDS.companyA,
        userId: ctx.auth.userId,
        entidade: 'Contato',
        entidadeId: CT,
        acao: 'EXCLUIR',
        antes: { conversas: [CONV1, CONV2], mensagens: 3, eventos: 2, sessoesAgente: 1, memorias: 4, arquivos: 1 },
        depois: { operacao: 'reset_atendimento' },
      }),
    )
    expect(mocks.publishConversationUpdated).toHaveBeenCalledTimes(2)
    expect(mocks.publishToConversation.mock.calls.map((call) => [String(call[0]._id), call[1]])).toEqual([
      [CONV1, 'conversation-reset'],
      [CONV2, 'conversation-reset'],
    ])
    expect(mocks.notifyContactMemories).toHaveBeenCalledWith(IDS.companyA, CT)
  })

  it('repetir o reset devolve zeros', async () => {
    await resetContactConversation(companyCtx(['admin']), CT)
    expect(await resetContactConversation(companyCtx(['admin']), CT)).toEqual({ contatoId: CT, conversas: 2, mensagens: 0, eventos: 0, sessoesAgente: 0, memorias: 0, arquivos: 0 })
  })

  it('Engramind fora do ar → o erro sobe e nada é apagado no Mongo', async () => {
    mocks.purge.mockReset()
    mocks.purge.mockRejectedValue(new DomainError(503, 'Engramind indisponível no momento. Tente novamente em instantes.', 'ENGRAMIND_UNAVAILABLE'))
    await expect(resetContactConversation(companyCtx(['admin']), CT)).rejects.toMatchObject({ status: 503 })
    expect(mocks.db.messages.docs).toHaveLength(4)
    expect(mocks.db.events.docs).toHaveLength(3)
    expect(mocks.db.sessions.docs).toHaveLength(2)
    expect(mocks.db.conversations.docs.find((item) => item._id === CONV1)).toMatchObject({ responsavelId: IDS.user })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('memória gravada por um turno em preparo entre a 1ª limpeza e a exclusão das sessões sai na 2ª limpeza', async () => {
    let sessionsAtSecondPurge: number | null = null
    mocks.purge.mockReset()
    mocks.purge
      .mockResolvedValueOnce({ memorias: 4, pendencias: 0 })
      .mockImplementationOnce(async () => {
        sessionsAtSecondPurge = mocks.db.sessions.docs.filter((doc) => doc.contactId === CT).length
        return { memorias: 1, pendencias: 0 }
      })
    const result = await resetContactConversation(companyCtx(['admin']), CT)
    // A 2ª limpeza roda com as sessões já apagadas (a porta de memória do turno não grava mais).
    expect(sessionsAtSecondPurge).toBe(0)
    expect(result.memorias).toBe(5)
  })

  it('falha na 2ª limpeza das memórias não desfaz o reset (vai ao log)', async () => {
    mocks.purge.mockReset()
    mocks.purge.mockResolvedValueOnce({ memorias: 4, pendencias: 0 }).mockRejectedValueOnce(new DomainError(503, 'Engramind indisponível'))
    expect(await resetContactConversation(companyCtx(['admin']), CT)).toMatchObject({ mensagens: 3, memorias: 4 })
    expect(mocks.recordAudit).toHaveBeenCalledTimes(1)
  })

  it('falha no storage não desfaz o reset (arquivos: 0)', async () => {
    mocks.deleteFiles.mockRejectedValue(new Error('S3 fora'))
    const result = await resetContactConversation(companyCtx(['admin']), CT)
    expect(result).toMatchObject({ mensagens: 3, arquivos: 0 })
  })

  it('contato inexistente, de outra empresa ou id inválido → 404 sem apagar nada', async () => {
    mocks.db.contacts.docs.push({ _id: 'c9c9c9c9c9c9c9c9c9c9c9c9', companyId: IDS.companyB })
    for (const id of ['c8c8c8c8c8c8c8c8c8c8c8c8', 'c9c9c9c9c9c9c9c9c9c9c9c9', 'nao-e-id']) {
      await expect(resetContactConversation(companyCtx(['admin']), id), id).rejects.toMatchObject({ status: 404 })
    }
    expect(mocks.purge).not.toHaveBeenCalled()
    expect(mocks.db.messages.docs).toHaveLength(4)
  })

  it('conversa do contato fora do escopo de quem reseta → 404, sem reset parcial', async () => {
    mocks.db.conversations.docs.find((item) => item._id === CONV2)!.filialId = IDS.branch2
    // Gerente (filial restrita à branch1) com a chave concedida no perfil.
    const ctx = companyCtx(['gerente'], [IDS.branch1])
    const scoped = { ...ctx, can: (key: string) => key === 'conversations.reset' || ctx.can(key as never) } as typeof ctx
    await expect(resetContactConversation(scoped, CT)).rejects.toMatchObject({ status: 404 })
    expect(mocks.purge).not.toHaveBeenCalled()
    expect(mocks.db.messages.docs).toHaveLength(4)
  })

  it('contato sem conversa: limpa só as memórias e as sessões', async () => {
    mocks.db.conversations.docs.splice(0, 2)
    const result = await resetContactConversation(companyCtx(['admin']), CT)
    expect(result).toEqual({ contatoId: CT, conversas: 0, mensagens: 0, eventos: 0, sessoesAgente: 1, memorias: 4, arquivos: 0 })
    expect(mocks.publishToConversation).not.toHaveBeenCalled()
  })
})
