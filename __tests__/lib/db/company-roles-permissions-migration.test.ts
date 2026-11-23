import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as Array<{ _id: string; companyId: string | null; permissoes: string[] }>,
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
    find: (filter: { permissoes: { $in: string[]; $ne: string } }) => ({
      select: () => ({
        lean: async () =>
          mocks.roles.filter((role) => role.permissoes.some((key) => filter.permissoes.$in.includes(key)) && !role.permissoes.includes(filter.permissoes.$ne)).map((role) => structuredClone(role)),
      }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      const before = role.permissoes.length
      role.permissoes = [...new Set([...role.permissoes, ...$addToSet.permissoes.$each])]
      return { modifiedCount: role.permissoes.length > before ? 1 : 0 }
    },
  },
}))

import { grantCompanyRolesPermissions } from '@/lib/db/migrations/company-roles-permissions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', companyId: null, permissoes: ['*'] },
    { _id: 'r-gestor', companyId: null, permissoes: ['company.users.view', 'company.users.edit'] },
    { _id: 'r-leitor', companyId: 'empresa-a', permissoes: ['company.users.view'] },
    { _id: 'r-vendedor', companyId: null, permissoes: ['funnel.view'] },
  ]
})

describe('migração das permissões dos perfis da empresa (ZC-26, P5)', () => {
  it('quem tem company.users.* ganha company.roles.* equivalente; os demais ficam sem; audita e roda uma vez', async () => {
    expect(await grantCompanyRolesPermissions()).toBe(2)
    expect(mocks.roles.find((role) => role._id === 'r-gestor')!.permissoes).toEqual(['company.users.view', 'company.users.edit', 'company.roles.view', 'company.roles.edit'])
    expect(mocks.roles.find((role) => role._id === 'r-leitor')!.permissoes).toEqual(['company.users.view', 'company.roles.view'])
    expect(mocks.roles.find((role) => role._id === 'r-vendedor')!.permissoes).toEqual(['funnel.view'])
    expect(mocks.roles.find((role) => role._id === 'r-admin')!.permissoes).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-leitor', companyId: 'empresa-a', userId: 'system-migration' }))

    mocks.recordAudit.mockClear()
    expect(await grantCompanyRolesPermissions()).toBe(0)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })
})
