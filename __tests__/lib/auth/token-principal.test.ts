import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  findOne: vi.fn(),
  getRoles: vi.fn(),
  viewAs: vi.fn(),
  create: vi.fn(),
}))

vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('@/lib/auth/session', () => ({ getSessionAuthId: mocks.session }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({ User: { findOne: (...a: unknown[]) => ({ lean: () => mocks.findOne(...a) }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: {} }))
vi.mock('@/lib/db/models/AuditLog', () => ({ AuditLog: { create: mocks.create } }))
vi.mock('@/lib/auth/access', () => ({
  getAccessControl: () => ({ load: async (_id: string, given: { roles: string[] }) => ({ assignment: given, roles: await mocks.getRoles(given.roles) }) }),
}))
vi.mock('@/lib/auth/regional-links', () => ({ expandRegionalLinks: async (links: unknown) => links }))
vi.mock('@/lib/auth/view-as', async (original) => ({ ...(await original<typeof import('@/lib/auth/view-as')>()), readViewAsRequest: mocks.viewAs }))

import { getAuthContext } from '@/lib/auth/server'
import { runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { recordAudit } from '@/lib/audit/record'
import { makeRoleRow } from '../../helpers/auth'

const profileOf = (authId: string, nome: string) => ({ _id: `id-${authId}`, authId, nome, ativo: true, atribuicao: { roles: ['role-vendedor'], extra: { empresas: [] } } })
const principal = { authId: 'auth-token', userId: 'id-auth-token', tokenId: 'tok-1', prefixo: 'ztn_AbCd1234' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session.mockResolvedValue('auth-sessao')
  mocks.findOne.mockImplementation(async ({ authId }: { authId: string }) => profileOf(authId, authId === 'auth-token' ? 'Dona do token' : 'Quem está no navegador'))
  mocks.getRoles.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...makeRoleRow(id.replace('role-', '')), id })))
  mocks.viewAs.mockResolvedValue({ header: 'usuario:outro', cookie: null })
})

describe('principal do token pessoal (MCP, ZC-19)', () => {
  it('dentro do token, o contexto é o do DONO do token, não a sessão do navegador', async () => {
    const ctx = await runWithTokenPrincipal(principal, () => getAuthContext())
    expect(ctx.authId).toBe('auth-token')
    expect(ctx.user.nome).toBe('Dona do token')
    expect(mocks.session).not.toHaveBeenCalled()
  })

  it('token ignora o "visualizar como" do cookie (nunca simula)', async () => {
    const ctx = await runWithTokenPrincipal(principal, () => getAuthContext())
    expect(ctx.viewAs).toBeNull()
    expect(mocks.viewAs).not.toHaveBeenCalled()
  })

  it('fora do token, continua lendo a sessão', async () => {
    mocks.viewAs.mockResolvedValue({ header: null, cookie: null })
    const ctx = await getAuthContext()
    expect(ctx.authId).toBe('auth-sessao')
  })

  it('dono inativo: 401', async () => {
    mocks.findOne.mockResolvedValue({ ...profileOf('auth-token', 'X'), ativo: false })
    await expect(runWithTokenPrincipal(principal, () => getAuthContext())).rejects.toMatchObject({ status: 401 })
  })

  it('auditoria grava a origem mcp com o token e a ferramenta; fora do token, sem origem', async () => {
    await runWithTokenPrincipal({ ...principal, ferramenta: 'tarefas_criar' }, () => recordAudit({ userId: 'u', entidade: 'Tarefa', entidadeId: 't', acao: 'CRIAR' }))
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ origem: { canal: 'mcp', tokenId: 'tok-1', tokenPrefixo: 'ztn_AbCd1234', ferramenta: 'tarefas_criar' } })
    await recordAudit({ userId: 'u', entidade: 'Tarefa', entidadeId: 't', acao: 'CRIAR' })
    expect(mocks.create.mock.calls[1]![0]).not.toHaveProperty('origem')
  })
})
