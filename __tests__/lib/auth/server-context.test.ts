import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  findOne: vi.fn(),
  getRoles: vi.fn(),
  expand: vi.fn(),
}))

vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('@/lib/auth/session', () => ({ getSessionAuthId: mocks.session }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({ User: { findOne: (...a: unknown[]) => ({ lean: () => mocks.findOne(...a) }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: {} }))
vi.mock('@/lib/auth/access', () => ({
  getAccessControl: () => ({
    load: async (_id: string, given: { roles: string[] }) => ({ assignment: given, roles: await mocks.getRoles(given.roles) }),
  }),
}))
vi.mock('@/lib/auth/regional-links', () => ({ expandRegionalLinks: mocks.expand }))
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn() } }))

import { getAuthEntry, getOptionalAuthContext } from '@/lib/auth/server'
import { makeRoleRow, IDS } from '../../helpers/auth'

const zaturno = { roles: ['role-vendedor'], extra: { empresas: [{ companyId: IDS.companyA, filiais: [IDS.branch1] }] } }
const profile = { _id: IDS.user, authId: 'auth-1', nome: 'Ana', email: 'ana@x.com', ativo: true, atribuicao: zaturno }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session.mockResolvedValue('auth-1')
  mocks.findOne.mockResolvedValue(profile)
  mocks.expand.mockImplementation(async (links: unknown) => links)
  mocks.getRoles.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...makeRoleRow(id.replace('role-', '')), id })))
})

describe('contexto de autorização (atribuições em users.atribuicao)', () => {
  it('lê cargos e vínculos da atribuição do perfil', async () => {
    const ctx = await getOptionalAuthContext()
    expect(ctx?.can('funnel.view')).toBe(true)
    expect(ctx?.companyIds).toEqual([IDS.companyA])
    expect(mocks.findOne).toHaveBeenCalledWith({ authId: 'auth-1' })
  })

  it('vínculo por regional: o contexto já traz as filiais da regional (escopo filial)', async () => {
    const regional = { roles: ['role-vendedor'], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: ['cccccccccccccccccccccccc'] }] } }
    mocks.findOne.mockResolvedValue({ ...profile, atribuicao: regional })
    mocks.expand.mockImplementation(async (links: Array<Record<string, unknown>>) => links.map((link) => ({ ...link, filiais: [IDS.branch1, IDS.branch2] })))
    const ctx = await getOptionalAuthContext()
    expect(mocks.expand).toHaveBeenCalledWith(regional.extra.empresas)
    expect(ctx?.user.empresas?.[0]?.filiais).toEqual([IDS.branch1, IDS.branch2])
  })

  it('perfil sem atribuição: sem cargos nem empresas', async () => {
    mocks.findOne.mockResolvedValue({ ...profile, atribuicao: undefined })
    const ctx = await getOptionalAuthContext()
    expect(ctx?.companyIds).toEqual([])
    expect(ctx?.can('funnel.view')).toBe(false)
  })

  it('perfil inativo ou inexistente → sem contexto (sem acesso)', async () => {
    mocks.findOne.mockResolvedValue({ ...profile, ativo: false })
    expect(await getOptionalAuthContext()).toBeNull()

    mocks.findOne.mockResolvedValue(null)
    expect(await getOptionalAuthContext()).toBeNull()
  })

  it('sem sessão → null, sem consultar o perfil', async () => {
    mocks.session.mockResolvedValue(null)
    expect(await getOptionalAuthContext()).toBeNull()
    expect(mocks.findOne).not.toHaveBeenCalled()
  })
})

describe('getAuthEntry (entrada das páginas)', () => {
  it('sem sessão → signed-out', async () => {
    mocks.session.mockResolvedValue(null)
    expect(await getAuthEntry()).toEqual({ status: 'signed-out' })
  })

  it('regressão: sessão sem perfil ou inativo → no-profile (não volta ao login)', async () => {
    mocks.findOne.mockResolvedValue(null)
    expect(await getAuthEntry()).toEqual({ status: 'no-profile' })

    mocks.findOne.mockResolvedValue({ ...profile, ativo: false })
    expect(await getAuthEntry()).toEqual({ status: 'no-profile' })
  })

  it('com perfil ativo → ok com o contexto', async () => {
    const entry = await getAuthEntry()
    expect(entry.status).toBe('ok')
    expect(entry.status === 'ok' && entry.ctx.authId).toBe('auth-1')
  })
})
