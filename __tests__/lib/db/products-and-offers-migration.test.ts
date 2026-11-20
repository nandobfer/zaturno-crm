import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  roles: [] as Array<{ _id: string; permissoes: string[] }>,
  recordAudit: vi.fn(),
  deleteMany: vi.fn(),
  indexes: vi.fn(),
  dropIndex: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('mongoose', () => ({
  default: { connection: { db: { collection: () => ({ deleteMany: mocks.deleteMany, indexes: mocks.indexes, dropIndex: mocks.dropIndex }) } } },
}))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    // Filtro da migração: tem offers.view, não tem products.view nem o coringa.
    find: () => ({
      select: () => ({
        lean: async () => mocks.roles.filter((role) => role.permissoes.includes('offers.view') && !role.permissoes.includes('products.view') && !role.permissoes.includes('*')),
      }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      if (role.permissoes.includes($addToSet.permissoes)) return { modifiedCount: 0 }
      role.permissoes.push($addToSet.permissoes)
      return { modifiedCount: 1 }
    },
  },
}))

import { grantProductsView, removeLegacyOffers } from '@/lib/db/migrations/products-and-offers'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['*'] },
    { _id: 'r-vend', permissoes: ['offers.view', 'clients.view'] },
    { _id: 'r-sem', permissoes: ['clients.view'] },
  ]
  mocks.deleteMany.mockResolvedValue({ deletedCount: 2 })
  mocks.indexes.mockResolvedValue([{ name: '_id_' }, { name: 'companyId_1_codigoExterno_1' }])
})

describe('migração products-and-offers', () => {
  it('quem via ofertas passa a ver produtos (auditado) e é idempotente', async () => {
    expect(await grantProductsView()).toBe(1)
    expect(mocks.roles[1]!.permissoes).toContain('products.view')
    expect(mocks.roles[2]!.permissoes).not.toContain('products.view')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-vend', depois: { permissoes: ['products.view'] } }))
    expect(await grantProductsView()).toBe(0)
  })

  it('remove ofertas no formato antigo e o índice único antigo', async () => {
    expect(await removeLegacyOffers()).toBe(2)
    expect(mocks.deleteMany).toHaveBeenCalledWith({ codigoExterno: { $exists: true } })
    expect(mocks.dropIndex).toHaveBeenCalledWith('companyId_1_codigoExterno_1')
    mocks.indexes.mockResolvedValue([{ name: '_id_' }])
    mocks.deleteMany.mockResolvedValue({ deletedCount: 0 })
    expect(await removeLegacyOffers()).toBe(0)
    expect(mocks.dropIndex).toHaveBeenCalledTimes(1)
  })
})
