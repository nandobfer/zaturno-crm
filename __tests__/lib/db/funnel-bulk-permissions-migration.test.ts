import { beforeEach, describe, expect, it, vi } from 'vitest'

type RoleDoc = { _id: string; slug: string; permissoes: string[] }

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as RoleDoc[],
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
    estimatedDocumentCount: async () => mocks.roles.length,
    find: ({ slug }: { slug: { $in: string[] } }) => ({
      select: () => ({ lean: async () => mocks.roles.filter((role) => slug.$in.includes(role.slug) && !role.permissoes.includes('*')) }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      const novas = $addToSet.permissoes.$each.filter((key) => !role.permissoes.includes(key))
      role.permissoes = [...role.permissoes, ...novas]
      return { modifiedCount: novas.length ? 1 : 0 }
    },
  },
}))

import { applyFunnelBulkPermissions } from '@/lib/db/migrations/funnel-bulk-permissions'

const byslug = (slug: string) => mocks.roles.find((role) => role.slug === slug)!.permissoes

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'a1', slug: 'admin', permissoes: ['*'] },
    { _id: 'a2', slug: 'diretoria', permissoes: ['funnel.view'] },
    { _id: 'a3', slug: 'gerente', permissoes: ['funnel.view', 'funnel.move', 'funnel.mark_lost'] },
    { _id: 'a4', slug: 'supervisor', permissoes: ['funnel.view', 'funnel.move'] },
    { _id: 'a5', slug: 'vendedor', permissoes: ['funnel.view', 'funnel.move', 'funnel.mark_lost'] },
  ]
})

describe('migração funnel-bulk-permissions', () => {
  it('liga Mover etapa em lote, Marcar como perdido em lote e Exportar na Diretoria, no Gerente e no Supervisor (com os requisitos)', async () => {
    expect(await applyFunnelBulkPermissions()).toEqual({ perfisAtualizados: 3 })
    expect(byslug('diretoria')).toEqual(expect.arrayContaining(['funnel.move_bulk', 'funnel.mark_lost_bulk', 'funnel.export', 'funnel.move', 'funnel.mark_lost']))
    expect(byslug('gerente')).toEqual(expect.arrayContaining(['funnel.move_bulk', 'funnel.mark_lost_bulk', 'funnel.export']))
    expect(byslug('supervisor')).toEqual(expect.arrayContaining(['funnel.move_bulk', 'funnel.mark_lost_bulk', 'funnel.export', 'funnel.mark_lost']))
    expect(byslug('vendedor')).toEqual(['funnel.view', 'funnel.move', 'funnel.mark_lost'])
    expect(byslug('admin')).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', acao: 'ATUALIZAR', entidadeId: 'a3', depois: { permissoes: ['funnel.move_bulk', 'funnel.mark_lost_bulk', 'funnel.export'] } }))
  })

  it('roda uma vez só: desligar depois em Perfis não é desfeito', async () => {
    await applyFunnelBulkPermissions()
    mocks.roles.find((role) => role.slug === 'supervisor')!.permissoes = ['funnel.view']
    expect(await applyFunnelBulkPermissions()).toBeNull()
    expect(byslug('supervisor')).toEqual(['funnel.view'])
  })

  it('sem perfis (bootstrap ainda não rodou): não marca e tenta de novo depois', async () => {
    mocks.roles = []
    expect(await applyFunnelBulkPermissions()).toBeNull()
    expect(mocks.markers.size).toBe(0)
  })
})
