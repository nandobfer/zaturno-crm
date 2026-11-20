import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  roles: [] as Array<{ _id: string; permissoes: string[] }>,
  recordAudit: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    find: ({ permissoes }: { permissoes: string }) => ({ select: () => ({ lean: async () => mocks.roles.filter((role) => role.permissoes.includes(permissoes)) }) }),
    updateOne: async ({ _id }: { _id: string }, { $pull }: { $pull: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = role.permissoes.filter((key) => key !== $pull.permissoes)
      return { modifiedCount: 1 }
    },
  },
}))

import { removeCampaignTemplatePermission } from '@/lib/db/migrations/remove-campaign-template-permission'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.roles = [
    { _id: 'r-ger', permissoes: ['campaigns.view', 'campaigns.templates.create'] },
    { _id: 'r-vend', permissoes: ['campaigns.view'] },
  ]
})

describe('migração remove-campaign-template-permission', () => {
  it('tira a chave dos perfis gravados com auditoria e é idempotente', async () => {
    expect(await removeCampaignTemplatePermission()).toBe(1)
    expect(mocks.roles[0]!.permissoes).toEqual(['campaigns.view'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-ger', acao: 'ATUALIZAR' }))
    expect(await removeCampaignTemplatePermission()).toBe(0)
  })
})
