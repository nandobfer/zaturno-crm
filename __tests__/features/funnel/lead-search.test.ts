import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clientFind: vi.fn(),
  contactFind: vi.fn(),
}))

const chain = (rows: unknown) => ({ select: () => ({ limit: () => ({ lean: async () => rows }) }) })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/funnel/services/lead-access', () => ({ leadScopeFilter: async () => ({ companyId: 'co1', filialId: { $in: ['f1'] } }), findScopedLead: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (filter: unknown) => chain(mocks.clientFind(filter)) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: (filter: unknown) => chain(mocks.contactFind(filter)) } }))

import { buildLeadFilter } from '@/features/funnel/services/lead-query'
import type { CompanyContext } from '@/lib/auth/context'
import type { LeadListQuery } from '@/features/funnel/schemas'

const ctx = { companyId: 'co1' } as unknown as CompanyContext
const search = (busca: string) => buildLeadFilter(ctx, { busca } as LeadListQuery)
type Filter = { $and: Array<Record<string, unknown>> }

beforeEach(() => {
  mocks.clientFind.mockReset().mockReturnValue([])
  mocks.contactFind.mockReset().mockReturnValue([])
})

describe('busca do funil por telefone (#74, DEF-07)', () => {
  it('procura celular e fixo de TODOS os contatos e encontra o lead pelo cliente do contato', async () => {
    mocks.contactFind.mockReturnValue([{ _id: 'ct1', clientId: 'cl1' }])
    const filter = (await search('(11) 99999-0001')) as Filter

    const contactQuery = mocks.contactFind.mock.calls[0][0]
    expect(contactQuery.companyId).toBe('co1')
    expect(contactQuery.$or).toEqual(
      expect.arrayContaining([{ celular: { $regex: '11999990001' } }, { telefone: { $regex: '11999990001' } }]),
    )
    // O telefone não fica restrito a contatos sem cliente.
    expect(contactQuery.$or.find((cond: Record<string, unknown>) => 'celular' in cond)).not.toHaveProperty('clientId')
    expect(filter.$and.at(-1)).toEqual({ $or: [{ clientId: { $in: ['cl1'] } }, { contactId: { $in: ['ct1'] } }] })
  })

  it('o escopo do usuário continua no filtro (a busca só restringe dentro dele)', async () => {
    const filter = (await search('99999')) as Filter
    expect(filter.$and[0]).toEqual({ companyId: 'co1', filialId: { $in: ['f1'] } })
  })

  it('texto não procura telefone, e o nome do contato sem cliente ignora acento', async () => {
    await search('joão')
    const contactQuery = mocks.contactFind.mock.calls[0][0]
    expect(contactQuery.$or).toHaveLength(1)
    const [{ clientId, nome }] = contactQuery.$or
    expect(clientId).toBeNull()
    expect(new RegExp(nome.$regex, nome.$options).test('JOAO SILVA')).toBe(true)
  })
})
