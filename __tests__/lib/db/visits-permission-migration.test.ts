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
    find: () => ({ select: () => ({ lean: async () => mocks.roles }) }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, ...$addToSet.permissoes.$each])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantVisitsPermissions } from '@/lib/db/migrations/visits-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-diretoria', slug: 'diretoria', permissoes: ['agenda.own', 'agenda.team', 'settings.portfolio.edit'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['agenda', 'configuracoes-carteira'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['agenda.own'] },
    { _id: 'r-financeiro', slug: 'financeiro', permissoes: ['quotes.view'] },
  ]
})

describe('migração visits-permission (issue #51)', () => {
  it('check-in para quem usa a própria agenda (exceto a Diretoria), equipe para quem vê a agenda da equipe e a configuração para quem altera os tipos', async () => {
    expect(await grantVisitsPermissions()).toBe(3)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-vendedor']).toEqual(['agenda.own', 'visits.view', 'visits.checkin'])
    expect(byId['r-diretoria']).toEqual(expect.arrayContaining(['visits.view', 'visits.team', 'settings.portfolio.visits']))
    expect(byId['r-diretoria']).not.toContain('visits.checkin')
    expect(byId['r-gerente']).toEqual(expect.arrayContaining(['visits.view', 'visits.checkin', 'visits.team']))
    // O grupo da aba Carteira já inclui a chave nova.
    expect(byId['r-gerente']).not.toContain('settings.portfolio.visits')
    expect(byId['r-financeiro']).toEqual(['quotes.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-vendedor', depois: { permissoes: ['visits.view', 'visits.checkin'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantVisitsPermissions()
    mocks.roles[3]!.permissoes = ['agenda.own']
    expect(await grantVisitsPermissions()).toBe(0)
    expect(mocks.roles[3]!.permissoes).toEqual(['agenda.own'])
  })
})
