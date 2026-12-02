import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  roles: [] as Array<{ _id: string; permissoes: string[] }>,
  recordAudit: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    find: ({ permissoes }: { permissoes: { $in: string[] } }) => ({
      select: () => ({ lean: async () => mocks.roles.filter((role) => role.permissoes.some((key) => permissoes.$in.includes(key))).map((role) => ({ ...role, permissoes: [...role.permissoes] })) }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $pull }: { $pull: { permissoes: { $in: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      const before = role.permissoes.length
      role.permissoes = role.permissoes.filter((key) => !$pull.permissoes.$in.includes(key))
      return { modifiedCount: role.permissoes.length === before ? 0 : 1 }
    },
  },
}))

import { removeIntegrationExplorePermissions } from '@/lib/db/migrations/remove-integration-explore-permissions'
import { catalog } from '@/lib/permissions/catalog'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['integrations.smtp.view', 'integrations.smtp.explore', 'integrations.auth.explore', 'integrations.crm_api.explore'] },
    { _id: 'r-vend', permissoes: ['integrations.crm_api.view'] },
  ]
})

describe('migração remove-integration-explore-permissions (ZC-82)', () => {
  it('tira só as 4 chaves sem API dos perfis gravados, com auditoria, e é idempotente', async () => {
    expect(await removeIntegrationExplorePermissions()).toBe(1)
    expect(mocks.roles[0]!.permissoes).toEqual(['integrations.smtp.view', 'integrations.crm_api.explore'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-admin', acao: 'ATUALIZAR', antes: { permissoes: ['integrations.smtp.explore', 'integrations.auth.explore'] }, depois: { permissoes: [] } }),
    )
    expect(await removeIntegrationExplorePermissions()).toBe(0)
  })

  it('as chaves removidas não existem mais no catálogo; as integrações com API mantêm explorar', () => {
    for (const id of ['auth', 'pusher', 'smtp', 'storage_s3']) expect(catalog.isKnownKey(`integrations.${id}.explore`)).toBe(false)
    expect(catalog.isKnownKey('integrations.crm_api.explore')).toBe(true)
  })
})
