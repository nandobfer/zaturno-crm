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
    find: (filter: { slug: string }) => ({ select: () => ({ lean: async () => mocks.roles.filter((role) => role.slug === filter.slug && !role.permissoes.includes('*')) }) }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, ...$addToSet.permissoes.$each])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantCompanyPlanPermissions } from '@/lib/db/migrations/company-plan-permissions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-diretoria', slug: 'diretoria', permissoes: ['dashboard.view'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['dashboard.view'] },
  ]
})

describe('migração das permissões do Meu plano (ZC-12)', () => {
  it('concede as duas folhas só à Diretoria (o Admin já tem o coringa), audita e roda uma vez', async () => {
    expect(await grantCompanyPlanPermissions()).toBe(1)
    expect(mocks.roles.find((role) => role.slug === 'diretoria')!.permissoes).toEqual(['dashboard.view', 'company_plan.view', 'company_plan.manage'])
    expect(mocks.roles.find((role) => role.slug === 'gerente')!.permissoes).toEqual(['dashboard.view'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-diretoria', userId: 'system-migration' }))
    mocks.roles.find((role) => role.slug === 'diretoria')!.permissoes = ['dashboard.view']
    expect(await grantCompanyPlanPermissions()).toBe(0)
  })
})
