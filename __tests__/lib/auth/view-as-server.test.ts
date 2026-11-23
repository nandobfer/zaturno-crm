import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeViewAs, encodeViewAsTabMap, type ViewAs } from '@nandobfer/perfix'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  findOne: vi.fn(),
  findById: vi.fn(),
  branchFindOne: vi.fn(),
  storeGet: vi.fn(),
  getRoles: vi.fn(),
  headers: new Map<string, string>(),
  cookies: new Map<string, string>(),
  warn: vi.fn(),
}))

vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (name: string) => mocks.headers.get(name) ?? null }),
  cookies: async () => ({ get: (name: string) => (mocks.cookies.has(name) ? { value: mocks.cookies.get(name) } : undefined) }),
}))
vi.mock('@/lib/auth/session', () => ({ getSessionAuthId: mocks.session }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    findOne: (...a: unknown[]) => ({ lean: () => mocks.findOne(...a) }),
    findById: (...a: unknown[]) => ({ select: () => ({ lean: () => mocks.findById(...a) }) }),
  },
}))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: (...a: unknown[]) => ({ select: () => ({ lean: () => mocks.branchFindOne(...a) }) }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: {} }))
vi.mock('@/lib/auth/access', () => ({
  getAccessControl: () => ({
    assignments: { get: mocks.storeGet },
    load: async (_id: string, given: { roles: string[] }) => ({ assignment: given, roles: await mocks.getRoles(given.roles) }),
  }),
  getRolesByIds: (ids: string[]) => mocks.getRoles(ids),
  // D1 (ZC-26): perfil da empresa nunca vale como global.
  getGlobalRolesByIds: (ids: string[]) => mocks.getRoles(ids),
}))
vi.mock('@/lib/auth/regional-links', () => ({ expandRegionalLinks: async (links: unknown) => links }))
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.warn, info: vi.fn() } }))

import { getAuthContext, getOptionalAuthContext, getRealAuthContext, requireRealAdministrator } from '@/lib/auth/server'
import { buildCompanyContext } from '@/lib/auth/context'
import { isAuthorizationError } from '@/lib/auth/errors'
import { IDS, makeCompany, makeRoleRow } from '../../helpers/auth'

const TARGET = 'cccccccccccccccccccccccc'
const adminAssignment = { roles: ['role-admin'], extra: { empresas: [] } }
const vendedorAssignment = { roles: ['role-vendedor'], extra: { empresas: [{ companyId: IDS.companyA, filiais: [IDS.branch1] }] } }
const adminProfile = { _id: IDS.user, authId: 'auth-admin', nome: 'Admin', email: 'a@x.com', ativo: true, atribuicao: adminAssignment }

const header = (viewAs: ViewAs | 'none') => mocks.headers.set('x-perfix-view-as', viewAs === 'none' ? 'none' : encodeViewAs(viewAs))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.headers.clear()
  mocks.cookies.clear()
  mocks.findOne.mockResolvedValue(adminProfile)
  mocks.session.mockResolvedValue('auth-admin')
  mocks.getRoles.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...makeRoleRow(id.replace('role-', '')), id })))
  mocks.findById.mockResolvedValue({ _id: TARGET, authId: 'auth-ana', nome: 'Ana', ativo: true })
  mocks.storeGet.mockResolvedValue(vendedorAssignment)
})

async function error403(fn: () => Promise<unknown>) {
  const error = await fn().catch((e: unknown) => e)
  return isAuthorizationError(error) ? { status: error.status, code: error.code } : null
}

describe('visualizar como — servidor', () => {
  it('simular usuário: permissões, empresas e carteira do alvo; autoria continua do administrador', async () => {
    header({ tipo: 'usuario', userId: TARGET })
    const ctx = await getAuthContext()
    expect(ctx.isAdministrator).toBe(false)
    expect(ctx.can('funnel.view')).toBe(true)
    expect(ctx.can('roles.edit')).toBe(false)
    expect(ctx.userId).toBe(IDS.user)
    expect(ctx.subjectId).toBe(TARGET)
    expect(ctx.companyIds).toEqual([IDS.companyA])
    expect(ctx.viewAs?.marker).toEqual({ tipo: 'usuario', alvoId: TARGET, alvoNome: 'Ana' })

    expect(buildCompanyContext(ctx, makeCompany(IDS.companyB))).toBeNull()
    const company = buildCompanyContext(ctx, makeCompany(IDS.companyA))!
    expect(await company.scope('funnel.view')).toEqual({
      allowed: true,
      dimensions: { filial: { kind: 'values', values: [IDS.branch1] }, carteira: { kind: 'values', values: [TARGET, null] } },
    })
  })

  it('quem não é administrador recebe 403 nas APIs e nada é simulado', async () => {
    mocks.findOne.mockResolvedValue({ ...adminProfile, atribuicao: vendedorAssignment })
    header({ tipo: 'usuario', userId: TARGET })
    expect(await error403(getAuthContext)).toEqual({ status: 403, code: 'VIEW_AS_FORBIDDEN' })
    const ctx = await getOptionalAuthContext()
    expect(ctx?.viewAs).toBeNull()
    expect(ctx?.subjectId).toBe(IDS.user)
  })

  it('alvo desativado: simulação recusada (403 VIEW_AS_INVALID) e páginas seguem com o acesso real', async () => {
    mocks.findById.mockResolvedValue({ _id: TARGET, authId: 'auth-ana', nome: 'Ana', ativo: false })
    header({ tipo: 'usuario', userId: 'dddddddddddddddddddddddd' })
    expect(await error403(getAuthContext)).toEqual({ status: 403, code: 'VIEW_AS_INVALID' })
    expect((await getOptionalAuthContext())?.isAdministrator).toBe(true)
  })

  it('filial simulada inativa: recusada; filial ausente: escopo de filial vazio até escolher', async () => {
    mocks.branchFindOne.mockResolvedValue(null)
    header({ tipo: 'cargo', roleId: 'role-gerente', escolhas: { filial: IDS.branch1 } })
    expect(await error403(getAuthContext)).toEqual({ status: 403, code: 'VIEW_AS_INVALID' })

    header({ tipo: 'cargo', roleId: 'role-gerente' })
    const ctx = await getAuthContext()
    expect(ctx.viewAs?.restringeFilial).toBe(true)
  })

  it('cabeçalho `none` desliga a simulação mesmo com o cookie de outra aba; sem cabeçalho vale o cookie da aba em foco', async () => {
    mocks.cookies.set('perfix-view-as', encodeViewAsTabMap({ t1: { tipo: 'usuario', userId: TARGET } }))
    mocks.cookies.set('perfix-view-as-tab', 't1')
    header('none')
    expect((await getAuthContext()).viewAs).toBeNull()

    mocks.headers.clear()
    expect((await getAuthContext()).viewAs?.tipo).toBe('usuario')

    mocks.cookies.set('perfix-view-as-tab', 't2')
    expect((await getAuthContext()).viewAs).toBeNull()
  })

  it('formato inválido: ignora a simulação e registra em log', async () => {
    mocks.headers.set('x-perfix-view-as', 'nao-e-base64!')
    expect((await getAuthContext()).viewAs).toBeNull()
    expect(mocks.warn).toHaveBeenCalled()
  })

  it('o seletor usa o acesso REAL: administrador simulando Vendedor continua podendo simular', async () => {
    header({ tipo: 'cargo', roleId: 'role-vendedor' })
    expect((await getAuthContext()).isAdministrator).toBe(false)
    expect((await getRealAuthContext()).isAdministrator).toBe(true)
    expect((await requireRealAdministrator()).userId).toBe(IDS.user)
  })
})
