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

import { grantMyDayPermissions } from '@/lib/db/migrations/my-day-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-diretoria', slug: 'diretoria', permissoes: ['clients.portfolio', 'configuracoes-carteira'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['agenda', 'settings.portfolio.view', 'settings.portfolio.return'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['clients.portfolio', 'agenda.own'] },
    { _id: 'r-financeiro', slug: 'financeiro', permissoes: ['quotes.view'] },
  ]
})

describe('migração my-day-permission (issue #90)', () => {
  it('Meu dia para quem usa a agenda ou a carteira; Resumo matinal para quem já altera a aba Carteira', async () => {
    expect(await grantMyDayPermissions()).toBe(3)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-vendedor']).toEqual(['clients.portfolio', 'agenda.own', 'my_day.view'])
    expect(byId['r-gerente']).toEqual(expect.arrayContaining(['my_day.view', 'settings.portfolio.morning_summary']))
    // O grupo da aba Carteira já inclui a chave nova.
    expect(byId['r-diretoria']).toEqual(['clients.portfolio', 'configuracoes-carteira', 'my_day.view'])
    expect(byId['r-financeiro']).toEqual(['quotes.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-vendedor', depois: { permissoes: ['my_day.view'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantMyDayPermissions()
    mocks.roles[3]!.permissoes = ['clients.portfolio']
    expect(await grantMyDayPermissions()).toBe(0)
    expect(mocks.roles[3]!.permissoes).toEqual(['clients.portfolio'])
  })
})
