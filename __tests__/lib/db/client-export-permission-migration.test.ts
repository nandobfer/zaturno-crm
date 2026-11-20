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
    find: (filter: { slug: { $in: string[] }; permissoes: { $ne: string } }) => ({
      select: () => ({ lean: async () => mocks.roles.filter((role) => filter.slug.$in.includes(role.slug) && !role.permissoes.includes(filter.permissoes.$ne)) }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, $addToSet.permissoes])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantClientExportPermission } from '@/lib/db/migrations/client-export-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', permissoes: ['*'] },
    { _id: 'r-diretoria', slug: 'diretoria', permissoes: ['clients.view'] },
    { _id: 'r-gerente', slug: 'gerente', permissoes: ['clients.view', 'clients.edit'] },
    { _id: 'r-vendedor', slug: 'vendedor', permissoes: ['clients.view', 'clients.edit'] },
  ]
})

describe('migração client-export-permission', () => {
  it('concede "Exportar clientes" à Diretoria e ao Gerente (Vendedor não), com auditoria', async () => {
    expect(await grantClientExportPermission()).toBe(2)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-diretoria']).toContain('clients.export')
    expect(byId['r-gerente']).toContain('clients.export')
    expect(byId['r-vendedor']).not.toContain('clients.export')
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-gerente', acao: 'ATUALIZAR', depois: { permissoes: ['clients.export'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantClientExportPermission()
    mocks.roles[2]!.permissoes = ['clients.view']
    expect(await grantClientExportPermission()).toBe(0)
    expect(mocks.roles[2]!.permissoes).toEqual(['clients.view'])
  })
})
