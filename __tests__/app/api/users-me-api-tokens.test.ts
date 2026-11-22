import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/** Tokens pessoais do MCP em Meu perfil (ZC-19): `view` lista, `manage` gera e revoga; "visualizar como" não gera nem revoga. */

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), list: vi.fn(), create: vi.fn(), revoke: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/mcp/services/personal-tokens', () => ({ listPersonalTokens: mocks.list, createPersonalToken: mocks.create, revokePersonalToken: mocks.revoke }))

import { GET, POST } from '@/app/api/users/me/api-tokens/route'
import { DELETE } from '@/app/api/users/me/api-tokens/[tokenId]/route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const caller = (permissoes: string[]) => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))
const noParams = { params: Promise.resolve({}) as Promise<Record<string, never>> }
const post = (body: unknown) => new NextRequest('http://localhost/api/users/me/api-tokens', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const tokenId = 'dddddddddddddddddddddddd'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue([])
  mocks.create.mockResolvedValue({ token: 'ztn_valor', item: { id: tokenId } })
  mocks.revoke.mockResolvedValue(undefined)
})

describe('/api/users/me/api-tokens', () => {
  it('sem a permissão nova: 403 em listar, gerar e revogar', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['clients.view']))
    expect((await GET(new NextRequest('http://localhost/api/users/me/api-tokens'), noParams)).status).toBe(403)
    expect((await POST(post({ nome: 'X', acesso: 'leitura' }), noParams)).status).toBe(403)
    expect((await DELETE(new NextRequest('http://localhost'), { params: Promise.resolve({ tokenId }) })).status).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('só view: lista, mas não gera nem revoga', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['profile.api_token.view']))
    expect((await GET(new NextRequest('http://localhost/api/users/me/api-tokens'), noParams)).status).toBe(200)
    expect((await POST(post({ nome: 'X', acesso: 'leitura' }), noParams)).status).toBe(403)
    expect((await DELETE(new NextRequest('http://localhost'), { params: Promise.resolve({ tokenId }) })).status).toBe(403)
  })

  it('manage: gera (201, valor só nesta resposta) e revoga; corpo inválido 400', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['profile.api_token.view', 'profile.api_token.manage']))
    const res = await POST(post({ nome: 'OpenCode', acesso: 'leitura', dominios: ['clientes'] }), noParams)
    expect(res.status).toBe(201)
    expect((await res.json()).data.token).toBe('ztn_valor')
    expect(mocks.create.mock.calls[0]![1]).toMatchObject({ nome: 'OpenCode', acesso: 'leitura', dominios: ['clientes'], expiracao: '90' })
    expect((await POST(post({ nome: '', acesso: 'tudo' }), noParams)).status).toBe(400)
    expect((await DELETE(new NextRequest('http://localhost'), { params: Promise.resolve({ tokenId }) })).status).toBe(200)
    expect(mocks.revoke).toHaveBeenCalledWith(expect.anything(), tokenId)
  })

  it('o administrador (coringa) gera sem a chave explícita', async () => {
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['admin'])))
    expect((await POST(post({ nome: 'X', acesso: 'escrita' }), noParams)).status).toBe(201)
  })

  it('"visualizar como": 403 VIEW_AS_READ_ONLY ao gerar e revogar', async () => {
    const ctx = { ...caller(['profile.api_token.view', 'profile.api_token.manage']), viewAs: { tipo: 'usuario', marker: {}, alvoNome: 'B', filial: null, restringeFilial: false } }
    mocks.getAuthContext.mockResolvedValue(ctx)
    const res = await POST(post({ nome: 'X', acesso: 'leitura' }), noParams)
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('VIEW_AS_READ_ONLY')
    expect((await DELETE(new NextRequest('http://localhost'), { params: Promise.resolve({ tokenId }) })).status).toBe(403)
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
