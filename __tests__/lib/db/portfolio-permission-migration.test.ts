import { beforeEach, describe, expect, it, vi } from 'vitest'
import { matchesFilter } from '../../helpers/mongo-filter'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as Array<{ _id: string; slug: string; permissoes: string[] }>,
  recordAudit: vi.fn(),
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const db = {
    collection: () => ({
      findOne: async ({ _id }: { _id: string }) => mocks.markers.get(_id) ?? null,
      updateOne: async ({ _id }: { _id: string }) => void mocks.markers.set(_id, { _id }),
    }),
  }
  return { ...actual, default: { ...actual.default, connection: { db } } }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    find: (filter: Record<string, unknown>) => ({ select: () => ({ lean: async () => mocks.roles.filter((role) => matchesFilter(role, filter)) }) }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, $addToSet.permissoes])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantPortfolioPermission } from '@/lib/db/migrations/portfolio-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['clients.view', 'clients.edit'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['clients.view'] },
    { _id: 'r-financeiro', slug: 'financeiro', permissoes: ['quotes.view'] },
  ]
})

describe('migração portfolio-permission', () => {
  it('concede "Ver a Minha carteira" a quem vê clientes (o Admin tem o coringa), com auditoria', async () => {
    expect(await grantPortfolioPermission()).toBe(2)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-gerente']).toContain('clients.portfolio')
    expect(byId['r-vendedor']).toContain('clients.portfolio')
    expect(byId['r-financeiro']).not.toContain('clients.portfolio')
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-vendedor', acao: 'ATUALIZAR', depois: { permissoes: ['clients.portfolio'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantPortfolioPermission()
    mocks.roles[2]!.permissoes = ['clients.view']
    expect(await grantPortfolioPermission()).toBe(0)
    expect(mocks.roles[2]!.permissoes).toEqual(['clients.view'])
  })
})
