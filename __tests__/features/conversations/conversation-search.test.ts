import { beforeEach, describe, expect, it, vi } from 'vitest'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const SPOKEN_CONVERSATION = 'dddddddddddddddddddddddd'

const mocks = vi.hoisted(() => ({ messageFind: vi.fn(), contactFind: vi.fn(), clientFind: vi.fn() }))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: (...a: unknown[]) => chain(() => mocks.contactFind(...a)) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (...a: unknown[]) => chain(() => mocks.clientFind(...a)) } }))
vi.mock('@/lib/db/models/Message', () => ({ Message: { find: (...a: unknown[]) => chain(() => mocks.messageFind(...a)) } }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ conversationScopeFilter: vi.fn(async () => ({ companyId: COMPANY })), findScopedConversation: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn() }))

import { buildConversationListFilter } from '@/features/conversations/services/conversation-query'

const ctx = { companyId: COMPANY, can: () => true } as never

beforeEach(() => {
  vi.clearAllMocks()
  mocks.contactFind.mockReturnValue([])
  mocks.clientFind.mockReturnValue([])
  mocks.messageFind.mockReturnValue([{ conversationId: SPOKEN_CONVERSATION }, { conversationId: SPOKEN_CONVERSATION }])
})

describe('busca do Atendimento nas transcrições (GO-DEV-768)', () => {
  it('encontra a conversa em que o cliente falou a palavra num áudio (só da empresa, só recebidos)', async () => {
    const and = await buildConversationListFilter(ctx, { busca: 'Colheitadeira' } as never)
    const filter = mocks.messageFind.mock.calls[0]![0] as { companyId: string; direcao: string; transcricaoBusca: RegExp }
    expect(filter.companyId).toBe(COMPANY)
    expect(filter.direcao).toBe('entrada')
    expect(filter.transcricaoBusca.test('preciso de pneu para a colheitadeira')).toBe(true)
    const search = and.at(-1) as { $or: Array<Record<string, { $in: unknown[] }>> }
    const byId = search.$or.find((condition) => '_id' in condition)!
    expect(byId._id.$in.map(String)).toEqual([SPOKEN_CONVERSATION])
    // O escopo do usuário continua valendo junto com a busca.
    expect(and[0]).toEqual({ companyId: COMPANY })
  })

  it('termo de uma letra não procura nas transcrições', async () => {
    await buildConversationListFilter(ctx, { busca: 'a' } as never)
    expect(mocks.messageFind).not.toHaveBeenCalled()
  })
})
