import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as Array<{ _id: string; slug: string; escopos: string[]; permissoes: string[] }>,
  roleFind: vi.fn(),
  roleUpdateOne: vi.fn(),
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
vi.mock('@/lib/db/models/Role', () => ({ Role: { find: mocks.roleFind, updateOne: mocks.roleUpdateOne } }))

import { addCompanyScopeToRoles, ROLE_SCOPE_EMPRESA_AUDIT_USER } from '@/lib/db/migrations/role-scope-empresa'

/** Simula o filtro Mongo da migração sobre a lista em memória. */
function applyFilter() {
  return mocks.roles.filter((role) => role.slug !== 'admin' && !role.permissoes.includes('*') && !role.escopos.includes('empresa'))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', slug: 'admin', escopos: [], permissoes: ['*'] },
    { _id: 'r-dir', slug: 'diretoria', escopos: [], permissoes: ['dashboard.view'] },
    { _id: 'r-vend', slug: 'vendedor', escopos: ['filial', 'carteira'], permissoes: ['funnel.view'] },
    { _id: 'r-novo', slug: 'novo', escopos: ['empresa'], permissoes: [] },
  ]
  mocks.roleFind.mockImplementation(() => ({ select: () => ({ lean: async () => applyFilter() }) }))
  mocks.roleUpdateOne.mockImplementation(async ({ _id }: { _id: string }, { $set }: { $set: { escopos: string[] } }) => {
    const role = mocks.roles.find((item) => item._id === _id)!
    role.escopos = $set.escopos
    return { modifiedCount: 1 }
  })
})

describe('migração role-scope-empresa', () => {
  it('perfis existentes (exceto Administrador) passam a restringir empresa, na ordem declarada, com auditoria', async () => {
    expect(await addCompanyScopeToRoles()).toBe(2)
    const bySlug = Object.fromEntries(mocks.roles.map((role) => [role.slug, role.escopos]))
    expect(bySlug).toEqual({ admin: [], diretoria: ['empresa'], vendedor: ['empresa', 'filial', 'carteira'], novo: ['empresa'] })
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ROLE_SCOPE_EMPRESA_AUDIT_USER,
        entidade: 'Perfil',
        entidadeId: 'r-vend',
        acao: 'ATUALIZAR',
        antes: { escopos: ['filial', 'carteira'] },
        depois: { escopos: ['empresa', 'filial', 'carteira'] },
      }),
    )
  })

  it('roda UMA vez: desmarcar depois não é desfeito', async () => {
    await addCompanyScopeToRoles()
    mocks.roles.find((role) => role.slug === 'diretoria')!.escopos = []
    mocks.roleFind.mockClear()
    expect(await addCompanyScopeToRoles()).toBe(0)
    expect(mocks.roleFind).not.toHaveBeenCalled()
  })
})
