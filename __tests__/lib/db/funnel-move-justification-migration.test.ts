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
    find: () => ({ select: () => ({ lean: async () => mocks.roles.filter((role) => !role.permissoes.includes('*')) }) }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, $addToSet.permissoes])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantMoveUnjustifiedPermission } from '@/lib/db/migrations/funnel-move-justification'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['*'] },
    { _id: 'r-gerente', permissoes: ['funnel.view', 'funnel.move', 'funnel.reopen'] },
    { _id: 'r-vendedor', permissoes: ['funnel.view', 'funnel.move', 'funnel.mark_lost'] },
  ]
})

describe('migração funnel-move-justification', () => {
  it('dá a dispensa só a quem move e reabre (gestão), com auditoria; Vendedor continua justificando', async () => {
    expect(await grantMoveUnjustifiedPermission()).toBe(1)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-gerente']).toContain('funnel.move_unjustified')
    expect(byId['r-vendedor']).not.toContain('funnel.move_unjustified')
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-gerente', acao: 'ATUALIZAR', depois: { permissoes: ['funnel.move_unjustified'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantMoveUnjustifiedPermission()
    mocks.roles[1]!.permissoes = ['funnel.view', 'funnel.move', 'funnel.reopen']
    expect(await grantMoveUnjustifiedPermission()).toBe(0)
    expect(mocks.roles[1]!.permissoes).not.toContain('funnel.move_unjustified')
  })
})
