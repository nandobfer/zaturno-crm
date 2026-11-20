import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as Array<{ _id: string; slug: string; permissoes: string[]; escopos: string[] }>,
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

import { grantAgendaPermissions } from '@/lib/db/migrations/agenda-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'], escopos: [] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['clients.portfolio', 'settings.goals.edit'], escopos: ['empresa', 'filial'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['clients.portfolio'], escopos: ['empresa', 'filial', 'carteira'] },
    { _id: 'r-financeiro', slug: 'financeiro', permissoes: ['quotes.view'], escopos: [] },
  ]
})

describe('migração agenda-permission', () => {
  it('vendedor ganha só as próprias; gerente ganha também a equipe e os tipos de compromisso (quem já altera configurações)', async () => {
    expect(await grantAgendaPermissions()).toBe(2)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-vendedor']).toEqual(['clients.portfolio', 'agenda.own'])
    expect(byId['r-gerente']).toEqual(expect.arrayContaining(['agenda.own', 'agenda.team', 'settings.portfolio.view', 'settings.portfolio.edit']))
    expect(byId['r-financeiro']).toEqual(['quotes.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-vendedor', depois: { permissoes: ['agenda.own'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantAgendaPermissions()
    mocks.roles[2]!.permissoes = ['clients.portfolio']
    expect(await grantAgendaPermissions()).toBe(0)
    expect(mocks.roles[2]!.permissoes).toEqual(['clients.portfolio'])
  })
})
