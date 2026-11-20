import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as Array<{ _id: string; permissoes: string[] }>,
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
    find: () => ({ select: () => ({ lean: async () => mocks.roles.filter((role) => !role.permissoes.includes('*')) }) }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, ...$addToSet.permissoes.$each])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantPriceImportPermission, grantProductSettingsPermissions } from '@/lib/db/migrations/product-settings-permissions'

const permissoes = (id: string) => mocks.roles.find((role) => role._id === id)!.permissoes

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['*'] },
    { _id: 'r-catalogo', permissoes: ['products.view', 'products.edit'] },
    { _id: 'r-vendedor', permissoes: ['products.view'] },
    { _id: 'r-cargas', permissoes: ['products.view', 'products.import'] },
  ]
})

describe('migração product-settings-permissions', () => {
  it('quem edita produtos ganha settings.products.view/manage; quem só vê, não; o admin (*) fica como está', async () => {
    expect(await grantProductSettingsPermissions()).toBe(1)
    expect(permissoes('r-catalogo')).toEqual(expect.arrayContaining(['settings.products.view', 'settings.products.manage']))
    expect(permissoes('r-vendedor')).toEqual(['products.view'])
    expect(permissoes('r-admin')).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-catalogo', depois: { permissoes: ['settings.products.view', 'settings.products.manage'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantProductSettingsPermissions()
    mocks.roles[1]!.permissoes = ['products.view', 'products.edit']
    expect(await grantProductSettingsPermissions()).toBe(0)
    expect(permissoes('r-catalogo')).toEqual(['products.view', 'products.edit'])
  })

  it('fase 4: quem importa a planilha de produtos ganha products.prices.import, uma vez só e com marcador próprio', async () => {
    await grantProductSettingsPermissions()
    expect(await grantPriceImportPermission()).toBe(1)
    expect(permissoes('r-cargas')).toEqual(['products.view', 'products.import', 'products.prices.import'])
    expect(permissoes('r-catalogo')).not.toContain('products.prices.import')
    expect(await grantPriceImportPermission()).toBe(0)
  })
})
