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

import { grantAlertsPermissions } from '@/lib/db/migrations/alerts-permissions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-diretoria', slug: 'diretoria', permissoes: ['dashboard.view'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['dashboard.view', 'funnel.view'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['dashboard.view', 'funnel.view'] },
    { _id: 'r-sac', slug: 'sac', permissoes: ['conversations.view'] },
  ]
})

describe('migração alerts-permissions (#166)', () => {
  it('quem acessa o Dashboard vê, resolve e ignora; Diretoria e Gerente veem a configuração; só o Gerente altera', async () => {
    expect(await grantAlertsPermissions()).toBe(3)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-vendedor']).toEqual(expect.arrayContaining(['alerts.view', 'alerts.resolve']))
    expect(byId['r-vendedor']).not.toContain('settings.alerts.view')
    expect(byId['r-diretoria']).toEqual(expect.arrayContaining(['alerts.view', 'alerts.resolve', 'settings.alerts.view']))
    expect(byId['r-diretoria']).not.toContain('settings.alerts.edit')
    expect(byId['r-gerente']).toEqual(expect.arrayContaining(['alerts.view', 'alerts.resolve', 'settings.alerts.view', 'settings.alerts.edit']))
    expect(byId['r-sac']).toEqual(['conversations.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-gerente', depois: { permissoes: ['alerts.view', 'alerts.resolve', 'settings.alerts.view', 'settings.alerts.edit'] } }))
  })

  it('roda uma vez só: permissão tirada depois não volta', async () => {
    await grantAlertsPermissions()
    mocks.roles[3]!.permissoes = ['dashboard.view']
    expect(await grantAlertsPermissions()).toBe(0)
    expect(mocks.roles[3]!.permissoes).toEqual(['dashboard.view'])
  })
})
