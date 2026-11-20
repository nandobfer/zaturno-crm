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
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, ...$addToSet.permissoes.$each])]
      return { modifiedCount: 1 }
    },
  },
}))

import { grantCampaignReportPermissions } from '@/lib/db/migrations/campaign-report-permissions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-admin', permissoes: ['*'] },
    { _id: 'r-gerente', permissoes: ['dashboard.view', 'campaigns.view', 'clients.view'] },
    { _id: 'r-sem-cliente', permissoes: ['dashboard.view', 'campaigns.view'] },
    { _id: 'r-config', permissoes: ['settings.datasources.view', 'settings.datasources.manage'] },
    { _id: 'r-so-dashboard', permissoes: ['dashboard.view'] },
  ]
})

describe('migração campaign-report-permissions', () => {
  it('concede as chaves conforme as permissões que o perfil já tem, com auditoria', async () => {
    expect(await grantCampaignReportPermissions()).toBe(3)
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId['r-gerente']).toEqual(expect.arrayContaining(['dashboard.campaign_report', 'dashboard.ranking', 'campaigns.clients']))
    expect(byId['r-sem-cliente']).toEqual(expect.arrayContaining(['dashboard.campaign_report', 'dashboard.ranking']))
    expect(byId['r-sem-cliente']).not.toContain('campaigns.clients')
    expect(byId['r-config']).toEqual(expect.arrayContaining(['settings.dashboards.view', 'settings.dashboards.edit']))
    expect(byId['r-so-dashboard']).toEqual(['dashboard.view'])
    expect(byId['r-admin']).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-gerente', acao: 'ATUALIZAR', depois: { permissoes: ['dashboard.campaign_report', 'dashboard.ranking', 'campaigns.clients'] } }))
  })

  it('roda uma vez só: chave tirada depois pelo Admin não volta', async () => {
    await grantCampaignReportPermissions()
    mocks.roles[1]!.permissoes = ['dashboard.view', 'campaigns.view', 'clients.view']
    expect(await grantCampaignReportPermissions()).toBe(0)
    expect(mocks.roles[1]!.permissoes).not.toContain('dashboard.campaign_report')
  })
})
