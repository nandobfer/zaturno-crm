import { beforeEach, describe, expect, it, vi } from 'vitest'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const VENDEDORA_A = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const VENDEDOR_B = 'cccccccccccccccccccccccc'
const CLIENT_CARTEIRA = 'dddddddddddddddddddddddd'
const CLIENT_LEAD = 'eeeeeeeeeeeeeeeeeeeeeeee'

const mocks = vi.hoisted(() => ({ clientFind: vi.fn(), leadFind: vi.fn() }))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (...a: unknown[]) => chain(() => mocks.clientFind(...a)) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: (...a: unknown[]) => chain(() => mocks.leadFind(...a)) } }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ conversationScopeFilter: vi.fn(async () => ({ companyId: COMPANY })), findScopedConversation: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn() }))

import { buildConversationListFilter } from '@/features/conversations/services/conversation-query'

const ctx = (bolsao = true) => ({ companyId: COMPANY, can: (key: string) => key !== 'conversations.bolsao' || bolsao }) as never

type Owners = { responsavelId: { $in: unknown[] } }
type Bolsao = { responsavelId: null; bolsaoDesde: unknown; clientId: { $in: unknown[] } }
const responsavelPart = (and: Record<string, unknown>[]) => and[1] as Owners | { $or: [Owners, Bolsao] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clientFind.mockReturnValue([{ _id: CLIENT_CARTEIRA }])
  mocks.leadFind.mockReturnValue([{ clientId: CLIENT_LEAD }, { clientId: CLIENT_CARTEIRA }])
})

describe('Atendimento: filtro de responsável inclui o Bolsão da carteira (GO-DEV-916)', () => {
  it('traz as conversas do responsável e as do Bolsão dos clientes dele (carteira ou lead em andamento)', async () => {
    const and = await buildConversationListFilter(ctx(), { responsavel: [VENDEDORA_A] } as never)
    const part = responsavelPart(and) as { $or: [Owners, Bolsao] }
    expect(part.$or[0].responsavelId.$in.map(String)).toEqual([VENDEDORA_A])
    expect(part.$or[1].responsavelId).toBeNull()
    expect(part.$or[1].bolsaoDesde).toEqual({ $ne: null })
    // União sem repetir o cliente que está nos dois vínculos.
    expect(part.$or[1].clientId.$in.map(String).sort()).toEqual([CLIENT_CARTEIRA, CLIENT_LEAD])

    const clientFilter = mocks.clientFind.mock.calls[0]![0] as { companyId: string; vendedorId: { $in: unknown[] } }
    expect(clientFilter.companyId).toBe(COMPANY)
    expect(clientFilter.vendedorId.$in.map(String)).toEqual([VENDEDORA_A])
    const leadFilter = mocks.leadFind.mock.calls[0]![0] as { companyId: string; etapa: { $in: string[] }; responsavelId: { $in: unknown[] } }
    expect(leadFilter.companyId).toBe(COMPANY)
    // Só leads em andamento: convertido/perdido não puxam a conversa.
    expect(leadFilter.etapa.$in).toEqual(['prospeccao', 'lead', 'venda_quente'])
    expect(leadFilter.responsavelId.$in.map(String)).toEqual([VENDEDORA_A])
    // O escopo do usuário continua na frente.
    expect(and[0]).toEqual({ companyId: COMPANY })
  })

  it('com mais de um responsável, soma as conversas de todos', async () => {
    const and = await buildConversationListFilter(ctx(), { responsavel: [VENDEDORA_A, VENDEDOR_B] } as never)
    const part = responsavelPart(and) as { $or: [Owners, Bolsao] }
    expect(part.$or[0].responsavelId.$in.map(String)).toEqual([VENDEDORA_A, VENDEDOR_B])
    expect((mocks.clientFind.mock.calls[0]![0] as { vendedorId: { $in: unknown[] } }).vendedorId.$in.map(String)).toEqual([VENDEDORA_A, VENDEDOR_B])
  })

  it('sem "Ver o Bolsão", fica só o responsável da conversa (não consulta carteira nem funil)', async () => {
    const and = await buildConversationListFilter(ctx(false), { responsavel: [VENDEDORA_A] } as never)
    expect((responsavelPart(and) as Owners).responsavelId.$in.map(String)).toEqual([VENDEDORA_A])
    expect(mocks.clientFind).not.toHaveBeenCalled()
    expect(mocks.leadFind).not.toHaveBeenCalled()
  })

  it('"Sem responsável" sozinho continua igual', async () => {
    const and = await buildConversationListFilter(ctx(), { responsavel: ['sem'] } as never)
    expect(responsavelPart(and)).toEqual({ responsavelId: { $in: [null] } })
    expect(mocks.clientFind).not.toHaveBeenCalled()
  })

  it('responsável sem clientes na carteira nem leads: só as conversas atribuídas a ele', async () => {
    mocks.clientFind.mockReturnValue([])
    mocks.leadFind.mockReturnValue([])
    const and = await buildConversationListFilter(ctx(), { responsavel: [VENDEDORA_A] } as never)
    expect((responsavelPart(and) as Owners).responsavelId.$in.map(String)).toEqual([VENDEDORA_A])
  })

  it('combina com a aba Bolsão e a filial (condições independentes no $and)', async () => {
    const filial = 'ffffffffffffffffffffffff'
    const and = await buildConversationListFilter(ctx(), { responsavel: [VENDEDORA_A], filial: [filial], filtro: 'bolsao' } as never)
    expect(and).toHaveLength(4)
    expect(and).toContainEqual({ responsavelId: null, bolsaoDesde: { $ne: null } })
    expect(JSON.stringify(and)).toContain(filial)
  })
})
