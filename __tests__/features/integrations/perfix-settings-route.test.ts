import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: null as unknown, settings: vi.fn(), roles: vi.fn() }))

vi.mock('@/lib/auth/server', async (original) => {
  const real = await original<typeof import('@/lib/auth/server')>()
  return { ...real, getAuthContext: async () => mocks.auth as never }
})
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: vi.fn() }, isPusherServerConfigured: () => false }))
vi.mock('@nandobfer/integracoes/mongoose', async () => {
  const { memoryPersistence } = await import('@nandobfer/integracoes/testing')
  return { mongoosePersistence: () => memoryPersistence() }
})
// O serviço do perfil padrão é o real; só o banco é simulado (`auth_settings` e os perfis globais).
vi.mock('@/lib/db/models/AuthSettings', () => ({ AUTH_SETTINGS_ID: 'global', AuthSettings: { findById: () => ({ lean: () => mocks.settings() }), updateOne: vi.fn() } }))
vi.mock('@/lib/db/models/Role', () => ({ Role: { find: () => ({ lean: () => mocks.roles() }) } }))
vi.mock('@/lib/db/models/RoleHierarchy', () => ({ comPosicao: async (rows: unknown[]) => rows }))

import { GET } from '@/app/api/integrations/[[...path]]/route'
import { buildAuthContext } from '@/lib/auth/context'
import { currentLegalVersion } from '@/lib/auth/terms'
import { makeRoleRow, makeUser } from '../../helpers/auth'

/**
 * ZC-71: a integração Perfix lê o perfil padrão salvo em `auth_settings` pelas regras do CRM. Perfil salvo que deixou
 * de valer (ex.: não restringe mais o escopo empresa) continua sendo o id salvo, fora das opções válidas — a tela não
 * o mostra como escolhido válido nem o cadastro como aberto.
 */

const ID = { vendedor: 'b00000000000000000000000', gerente: 'e00000000000000000000000' }
const row = (slug: keyof typeof ID, overrides: Record<string, unknown> = {}) => makeRoleRow(slug, { _id: ID[slug], ...overrides })

beforeEach(() => {
  vi.clearAllMocks()
  const base = buildAuthContext(makeUser([]))
  mocks.auth = { ...base, authId: 'auth-1', can: (key: string) => key === 'integrations.perfix.view' }
  vi.mocked(currentLegalVersion).mockResolvedValue(1)
  mocks.settings.mockResolvedValue({ _id: 'global', defaultRoleId: ID.vendedor, version: 5 })
})

describe('GET /api/integrations/perfix/settings', () => {
  it('perfil salvo ainda válido: é o escolhido e está entre as opções', async () => {
    mocks.roles.mockResolvedValue([row('vendedor'), row('gerente')])
    const data = (await (await GET(new Request('http://crm/api/integrations/perfix/settings'), { params: Promise.resolve({ path: ['perfix', 'settings'] }) })).json()).data
    expect(data).toMatchObject({ defaultRoleId: ID.vendedor, version: 5, closedReason: null })
    expect(data.roleOptions.map((item: { id: string }) => item.id)).toContain(ID.vendedor)
  })

  it('perfil salvo que deixou de restringir o escopo empresa: o id salvo volta fora das opções válidas', async () => {
    mocks.roles.mockResolvedValue([row('vendedor', { escopos: [] }), row('gerente')])
    const res = await GET(new Request('http://crm/api/integrations/perfix/settings'), { params: Promise.resolve({ path: ['perfix', 'settings'] }) })
    expect(res.status).toBe(200)
    const data = (await res.json()).data
    expect(data.defaultRoleId).toBe(ID.vendedor)
    const options = data.roleOptions.map((item: { id: string }) => item.id)
    expect(options).not.toContain(ID.vendedor)
    expect(options).toContain(ID.gerente)
  })

  it('sem termos publicados, o motivo do cadastro fechado vem junto', async () => {
    mocks.roles.mockResolvedValue([row('vendedor'), row('gerente')])
    vi.mocked(currentLegalVersion).mockResolvedValue(0)
    const data = (await (await GET(new Request('http://crm/api/integrations/perfix/settings'), { params: Promise.resolve({ path: ['perfix', 'settings'] }) })).json()).data
    expect(data.closedReason).toContain('Termos e privacidade')
  })
})
