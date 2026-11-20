import { beforeEach, describe, expect, it, vi } from 'vitest'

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
    find: (filter: { permissoes: { $ne: string } }) => ({ select: () => ({ lean: async () => mocks.roles.filter((role) => !role.permissoes.includes(filter.permissoes.$ne)) }) }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, ...$addToSet.permissoes.$each])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantAlertsBulkIgnorePermission } from '@/lib/db/migrations/alerts-bulk-ignore-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-diretoria', slug: 'diretoria', permissoes: ['alerts.view', 'alerts.resolve'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['alerts.view', 'alerts.resolve'] },
    { _id: 'r-gerente-sem', slug: 'gerente', permissoes: ['alerts.view'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['alerts.view', 'alerts.resolve'] },
  ]
})

describe('migração alerts-bulk-ignore-permission (#287)', () => {
  it('só o Gerente que já ignora alertas recebe o lote, com auditoria', async () => {
    expect(await grantAlertsBulkIgnorePermission()).toBe(1)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-gerente']).toContain('alerts.bulk_ignore')
    expect(byId['r-gerente-sem']).toEqual(['alerts.view'])
    expect(byId['r-diretoria']).not.toContain('alerts.bulk_ignore')
    expect(byId['r-vendedor']).not.toContain('alerts.bulk_ignore')
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-gerente', depois: { permissoes: ['alerts.bulk_ignore'] } }))
  })

  it('roda uma vez só: permissão tirada depois não volta', async () => {
    await grantAlertsBulkIgnorePermission()
    mocks.roles[2]!.permissoes = ['alerts.view', 'alerts.resolve']
    expect(await grantAlertsBulkIgnorePermission()).toBe(0)
    expect(mocks.roles[2]!.permissoes).toEqual(['alerts.view', 'alerts.resolve'])
  })
})
