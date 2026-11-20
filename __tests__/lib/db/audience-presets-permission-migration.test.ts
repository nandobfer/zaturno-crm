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
    find: (filter: { permissoes: { $ne: string } }) => ({ select: () => ({ lean: async () => mocks.roles.filter((role) => !role.permissoes.includes(filter.permissoes.$ne)) }) }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, $addToSet.permissoes])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantAudiencePresetsPermission } from '@/lib/db/migrations/audience-presets-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['*'] },
    { _id: 'r-diretoria', permissoes: ['settings.goals.view', 'settings.goals.edit'] },
    { _id: 'r-gerente', permissoes: ['campaigns.view', 'campaigns.approve'] },
    { _id: 'r-vendedor', permissoes: ['campaigns.view', 'campaigns.edit'] },
  ]
})

describe('migração audience-presets-permission (#197)', () => {
  it('concede "Configurar públicos prontos" a quem altera metas ou aprova campanhas (Vendedor não), com auditoria', async () => {
    expect(await grantAudiencePresetsPermission()).toBe(2)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-diretoria']).toContain('settings.audiences.edit')
    expect(byId['r-gerente']).toContain('settings.audiences.edit')
    expect(byId['r-vendedor']).not.toContain('settings.audiences.edit')
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-gerente', depois: { permissoes: ['settings.audiences.edit'] } }))
  })

  it('roda uma vez só', async () => {
    await grantAudiencePresetsPermission()
    mocks.roles[2]!.permissoes = ['campaigns.approve']
    expect(await grantAudiencePresetsPermission()).toBe(0)
    expect(mocks.roles[2]!.permissoes).toEqual(['campaigns.approve'])
  })
})
