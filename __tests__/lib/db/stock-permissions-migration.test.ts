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

import { grantStockPermissions } from '@/lib/db/migrations/stock-permissions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['products.view'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['products.view', 'products.import'] },
    { _id: 'r-cadastro', slug: 'cadastro', permissoes: ['products.import'] },
    { _id: 'r-financeiro', slug: 'financeiro', permissoes: ['quotes.view'] },
  ]
})

describe('migração stock-permissions (issue #116)', () => {
  it('Ver estoque aos perfis de fábrica e Importar estoque a quem importa produtos, com auditoria', async () => {
    expect(await grantStockPermissions()).toBe(4)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-vendedor']).toContain('stock.view')
    expect(byId['r-gerente']).toEqual(expect.arrayContaining(['stock.view', 'stock.import']))
    expect(byId['r-cadastro']).toEqual(['products.import', 'stock.import'])
    expect(byId['r-financeiro']).toEqual(['quotes.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-cadastro', acao: 'ATUALIZAR', depois: { permissoes: ['stock.import'] } }))
  })

  it('roda uma vez só: permissão tirada depois pelo Admin não volta', async () => {
    await grantStockPermissions()
    mocks.roles[1]!.permissoes = ['products.view']
    expect(await grantStockPermissions()).toBe(0)
    expect(mocks.roles[1]!.permissoes).toEqual(['products.view'])
  })
})
