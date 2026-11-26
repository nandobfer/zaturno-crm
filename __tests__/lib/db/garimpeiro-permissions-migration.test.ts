import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as Array<{ _id: string; companyId?: string; permissoes: string[] }>,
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
    find: (filter: { permissoes: string; $nor: Array<{ permissoes: string | { $all: string[] } }> }) => ({
      select: () => ({
        lean: async () =>
          mocks.roles.filter(
            (role) =>
              role.permissoes.includes(filter.permissoes) &&
              !filter.$nor.some((cond) => (typeof cond.permissoes === 'string' ? role.permissoes.includes(cond.permissoes) : cond.permissoes.$all.every((key) => role.permissoes.includes(key)))),
          ),
      }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, ...$addToSet.permissoes.$each])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantGarimpeiroPermissions } from '@/lib/db/migrations/garimpeiro-permissions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['*'] },
    { _id: 'r-config', permissoes: ['sales_agent.configure'] },
    { _id: 'r-empresa', companyId: 'c1', permissoes: ['sales_agent.configure', 'garimpeiro.view'] },
    { _id: 'r-vendedor', permissoes: ['funnel.view'] },
  ]
})

describe('migração garimpeiro-permissions (ZC-50)', () => {
  it('quem configura o Agente Atendente ganha ver e configurar o Garimpeiro (perfis globais e da empresa)', async () => {
    expect(await grantGarimpeiroPermissions()).toBe(2)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-config']).toEqual(expect.arrayContaining(['garimpeiro.view', 'garimpeiro.configure']))
    expect(byId['r-empresa']).toEqual(expect.arrayContaining(['garimpeiro.view', 'garimpeiro.configure']))
    expect(byId['r-vendedor']).toEqual(['funnel.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', entidadeId: 'r-empresa', depois: { permissoes: ['garimpeiro.configure'] } }))
  })

  it('roda uma vez só', async () => {
    await grantGarimpeiroPermissions()
    mocks.roles[3]!.permissoes = ['sales_agent.configure']
    expect(await grantGarimpeiroPermissions()).toBe(0)
    expect(mocks.roles[3]!.permissoes).toEqual(['sales_agent.configure'])
  })
})
