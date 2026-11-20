import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  messages: [] as Record<string, unknown>[],
  messageFind: vi.fn(),
  eventFind: vi.fn(),
  findScoped: vi.fn(),
  events: [] as Record<string, unknown>[],
  users: [] as Array<{ _id: string; nome: string }>,
  userFind: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: { find: (filter: unknown) => (mocks.messageFind(filter), chain(mocks.messages)) },
}))
vi.mock('@/lib/db/models/ConversationEvent', () => ({
  ConversationEvent: { find: (filter: unknown) => (mocks.eventFind(filter), chain(mocks.events)) },
}))
// Perfis no Mongo: a busca de nomes NÃO filtra por `ativo` nem por vínculo com a empresa.
vi.mock('@/lib/db/models/User', () => ({
  User: {
    find: (filter: { _id: { $in: Array<{ toString(): string }> } }) => {
      mocks.userFind(filter)
      const ids = filter._id.$in.map(String)
      return chain(mocks.users.filter((user) => ids.includes(user._id)))
    },
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: {} }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: {} }))
vi.mock('@/lib/db/models/Client', () => ({ Client: {} }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: {} }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: {} }))
// Membros vinculados vazios: o nome não pode depender deles.
vi.mock('@/features/users/services/company-members', () => ({ memberNames: vi.fn(async () => new Map()), listCompanyMembers: vi.fn(async () => []) }))
vi.mock('@/features/conversations/services/conversation-access', () => ({
  findScopedConversation: mocks.findScoped,
  conversationScopeFilter: vi.fn(),
}))

import { getTimeline } from '@/features/conversations/services/conversation-query'
import { companyCtx } from '../../helpers/auth'

const CONV = 'c0000000000000000000000c'
const message = (i: number) => ({ _id: `m${i}`, direcao: 'entrada', autor: 'contato', tipo: 'text', conteudo: { texto: `oi ${i}` }, status: 'recebida', enviadaEm: new Date(Date.UTC(2026, 8, 29, 12, 0, 60 - i)) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.messages = []
  mocks.events = []
  mocks.users = []
  mocks.findScoped.mockResolvedValue({ _id: CONV })
})

describe('autor na linha do tempo', () => {
  const USER = 'aaaaaaaaaaaaaaaaaaaaaaaa'

  it('mensagem enviada mantém o nome do autor ao recarregar, mesmo sem vínculo explícito com a empresa (regressão)', async () => {
    mocks.users = [{ _id: USER, nome: 'Fernando' }]
    mocks.messages = [{ ...message(1), direcao: 'saida', autor: 'usuario', userId: USER, status: 'enviada' }]
    mocks.events = [{ _id: 'e1', tipo: 'assumida', userId: USER, em: new Date(Date.UTC(2026, 8, 29, 11, 0, 0)) }]
    const result = await getTimeline(companyCtx(['vendedor']), CONV, undefined, 50)
    expect(result.items.find((item) => item.id === 'm1')).toMatchObject({ autorNome: 'Fernando' })
    expect(result.items.find((item) => item.id === 'e1')).toMatchObject({ userNome: 'Fernando' })
    expect(mocks.userFind.mock.calls[0]![0]).not.toHaveProperty('ativo')
  })

  it('mensagem sem usuário (contato) não busca perfis e fica sem autor', async () => {
    mocks.messages = [message(1)]
    const result = await getTimeline(companyCtx(['vendedor']), CONV, undefined, 50)
    expect(result.items[0]).toMatchObject({ autorNome: null })
    expect(mocks.userFind).not.toHaveBeenCalled()
  })
})

describe('linha do tempo da conversa', () => {
  it('primeira página sem "antes" e sem mais páginas não filtra eventos por data (regressão: em: {} → CastError)', async () => {
    mocks.messages = [message(1), message(2)]
    const result = await getTimeline(companyCtx(['vendedor']), CONV, undefined, 50)
    const filter = mocks.eventFind.mock.calls[0]![0] as Record<string, unknown>
    expect('em' in filter).toBe(false)
    expect(result.hasMore).toBe(false)
    expect(result.items.map((item) => item.id)).toEqual(['m2', 'm1'])
  })

  it('com mais páginas, eventos começam na mensagem mais antiga da página', async () => {
    mocks.messages = [message(1), message(2), message(3)]
    const result = await getTimeline(companyCtx(['vendedor']), CONV, undefined, 2)
    const filter = mocks.eventFind.mock.calls[0]![0] as { em: Record<string, unknown> }
    expect(result.hasMore).toBe(true)
    expect(filter.em).toEqual({ $gte: message(2).enviadaEm })
  })

  it('com "antes", mensagens e eventos ficam limitados à data', async () => {
    const antes = new Date(Date.UTC(2026, 8, 29, 12, 0, 0))
    await getTimeline(companyCtx(['vendedor']), CONV, antes, 50)
    expect(mocks.messageFind.mock.calls[0]![0]).toMatchObject({ enviadaEm: { $lt: antes } })
    expect(mocks.eventFind.mock.calls[0]![0]).toMatchObject({ em: { $lt: antes } })
  })
})
