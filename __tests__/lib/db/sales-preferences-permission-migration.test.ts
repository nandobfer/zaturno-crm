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

import { grantSalesPreferencesPermission } from '@/lib/db/migrations/sales-preferences-permission'

const KEY = 'settings.sales.preferences.edit'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['settings.sales.view', 'settings.sales.edit'] },
    { _id: 'r-diretoria', slug: 'diretoria', permissoes: ['settings.sales.view'] },
  ]
})

describe('migração sales-preferences-permission (issue #123)', () => {
  it('concede a quem edita os modelos de proposta (o Admin tem o coringa), com auditoria', async () => {
    expect(await grantSalesPreferencesPermission()).toBe(1)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-gerente']).toContain(KEY)
    expect(byId['r-diretoria']).not.toContain(KEY)
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-gerente', acao: 'ATUALIZAR', depois: { permissoes: [KEY] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantSalesPreferencesPermission()
    mocks.roles[1]!.permissoes = ['settings.sales.edit']
    expect(await grantSalesPreferencesPermission()).toBe(0)
    expect(mocks.roles[1]!.permissoes).toEqual(['settings.sales.edit'])
  })
})
