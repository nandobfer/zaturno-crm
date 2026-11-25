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
    find: (filter: { permissoes: { $in: string[]; $nin: string[] } }) => ({
      select: () => ({ lean: async () => mocks.roles.filter((role) => filter.permissoes.$in.some((key) => role.permissoes.includes(key)) && !filter.permissoes.$nin.some((key) => role.permissoes.includes(key))) }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, $addToSet.permissoes])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantWhatsAppCostsPermissions } from '@/lib/db/migrations/whatsapp-costs-permissions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['*'] },
    { _id: 'r-gerente', permissoes: ['settings.whatsapp.view', 'settings.whatsapp.edit'] },
    { _id: 'r-empresa', companyId: 'c1', permissoes: ['settings.whatsapp.view'] },
    { _id: 'r-vendedor', permissoes: ['conversations.view'] },
  ]
})

describe('migração whatsapp-costs-permissions (ZC-45)', () => {
  it('quem vê o WhatsApp passa a ver os custos (perfis globais e de empresa); definir limites não é concedido', async () => {
    expect(await grantWhatsAppCostsPermissions()).toBe(2)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-gerente']).toContain('settings.whatsapp.costs.view')
    expect(byId['r-empresa']).toContain('settings.whatsapp.costs.view')
    expect(Object.values(byId).flat()).not.toContain('settings.whatsapp.costs.edit')
    expect(byId['r-vendedor']).toEqual(['conversations.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', entidade: 'Perfil', entidadeId: 'r-empresa', depois: { permissoes: ['settings.whatsapp.costs.view'] } }))
  })

  it('roda uma vez só', async () => {
    await grantWhatsAppCostsPermissions()
    mocks.roles[1]!.permissoes = ['settings.whatsapp.view']
    expect(await grantWhatsAppCostsPermissions()).toBe(0)
    expect(mocks.roles[1]!.permissoes).toEqual(['settings.whatsapp.view'])
  })
})
