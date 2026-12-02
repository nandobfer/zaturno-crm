import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  reviewBatch: vi.fn(),
  createBatch: vi.fn(),
  retryBatch: vi.fn(),
  listAssignableRoles: vi.fn(),
  listCompanies: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/features/users/services/batch-create-service', () => ({ reviewBatch: mocks.reviewBatch, createBatch: mocks.createBatch, retryBatch: mocks.retryBatch }))
vi.mock('@/features/users/services/user-admin-service', () => ({ listAssignableRoles: mocks.listAssignableRoles }))
vi.mock('@/features/companies/services/company-service', () => ({ listCompanies: mocks.listCompanies, createCompany: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { POST as create } from '@/app/api/users/batch-create/route'
import { POST as validate } from '@/app/api/users/batch-create/validate/route'
import { POST as retry } from '@/app/api/users/batch-create/retry/route'
import { GET as assignableRoles } from '@/app/api/users/assignable-roles/route'
import { GET as companies } from '@/app/api/companies/route'
import { requiresForPath } from '@/features/layout/utils/route-permissions'
import { catalog } from '@/lib/permissions/catalog'
import { BOOTSTRAP_ROLES } from '@/lib/permissions/bootstrap-roles'

const ctx = (keys: string[]) => ({
  userId: 'u1',
  authId: 'c1',
  isAdministrator: false,
  can: (key: string) => keys.includes(key),
  canAny: (list: string[]) => list.some((key) => keys.includes(key)),
})
const params = { params: Promise.resolve({}) }
const post = (path: string, body: unknown) => new NextRequest(`http://localhost/api/users/${path}`, { method: 'POST', body: JSON.stringify(body) })
const body = { texto: 'Ana Souza; ana@x.com; 44999990001', cargos: ['cccccccccccccccccccccccc'], empresas: [] }
const retryBody = { pessoas: [{ nome: 'Ana Souza', email: 'ana@x.com', telefone: '44999990001' }], cargos: body.cargos, empresas: [] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.reviewBatch.mockResolvedValue({ linhas: [], contagem: {}, limite: 200 })
  mocks.createBatch.mockResolvedValue({ lote: 'l1', criados: [], falhos: [], ignorados: [] })
  mocks.retryBatch.mockResolvedValue({ criados: [], falhos: [], jaCadastrados: [] })
  mocks.listAssignableRoles.mockResolvedValue([])
  mocks.listCompanies.mockResolvedValue([])
})

describe('rotas do cadastro em lote', () => {
  it('revisão, envio e reenvio funcionam com users.invite_batch', async () => {
    const auth = ctx(['users.view', 'users.invite_batch'])
    mocks.getAuthContext.mockResolvedValue(auth)
    expect((await validate(post('batch-create/validate', body), params)).status).toBe(200)
    expect((await create(post('batch-create', body), params)).status).toBe(200)
    expect((await retry(post('batch-create/retry', retryBody), params)).status).toBe(200)
    // Sem `acesso`, vale a senha temporária de antes (ZC-82).
    expect(mocks.createBatch).toHaveBeenCalledWith({ ...body, acesso: 'senha' }, auth)
    expect(mocks.retryBatch).toHaveBeenCalledWith({ ...retryBody, acesso: 'senha', pessoas: [{ ...retryBody.pessoas[0], telefone: '5544999990001' }] }, auth)
  })

  it('403 sem users.invite_batch (users.edit não basta), sem chamar o serviço', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['users.view', 'users.edit']))
    expect((await validate(post('batch-create/validate', body), params)).status).toBe(403)
    expect((await create(post('batch-create', body), params)).status).toBe(403)
    expect((await retry(post('batch-create/retry', retryBody), params)).status).toBe(403)
    expect(mocks.createBatch).not.toHaveBeenCalled()
  })

  it('400 com a mensagem do schema quando falta perfil', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['users.invite_batch']))
    const res = await create(post('batch-create', { ...body, cargos: [] }), params)
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toMatch(/Escolha ao menos um perfil/)
    expect(mocks.createBatch).not.toHaveBeenCalled()
  })

  it('só com users.invite_batch, a tela lê os perfis atribuíveis e as empresas', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['users.view', 'users.invite_batch']))
    expect((await assignableRoles(new NextRequest('http://localhost/api/users/assignable-roles'), params)).status).toBe(200)
    expect((await companies(new NextRequest('http://localhost/api/companies'), params)).status).toBe(200)

    mocks.getAuthContext.mockResolvedValue(ctx(['users.view']))
    expect((await assignableRoles(new NextRequest('http://localhost/api/users/assignable-roles'), params)).status).toBe(403)
    expect((await companies(new NextRequest('http://localhost/api/companies'), params)).status).toBe(403)
  })
})

describe('selo do plano na lista de empresas (ZC-12)', () => {
  const list = [{ id: 'a', slug: 'acme', nome: 'Acme', plano: { id: 'lua', nome: 'Lua', descontinuadoAte: null } }]
  const read = async () => (await (await companies(new NextRequest('http://localhost/api/companies'), params)).json()).data

  it('com companies.view, o plano em vigor vem junto', async () => {
    mocks.listCompanies.mockResolvedValue(list)
    mocks.getAuthContext.mockResolvedValue(ctx(['companies.view']))
    expect((await read())[0].plano).toEqual({ id: 'lua', nome: 'Lua', descontinuadoAte: null })
  })

  it('só com users.invite_batch (cadastro em lote), as empresas vêm sem o plano', async () => {
    mocks.listCompanies.mockResolvedValue(list)
    mocks.getAuthContext.mockResolvedValue(ctx(['users.view', 'users.invite_batch']))
    const [company] = await read()
    expect(company).toMatchObject({ id: 'a', nome: 'Acme', plano: null })
  })
})

describe('permissão users.invite_batch', () => {
  it('está no catálogo, guarda a página e fica fora dos cargos iniciais (só Admin pelo *)', () => {
    expect(catalog.isKnownKey('users.invite_batch')).toBe(true)
    expect(requiresForPath('/administracao/usuarios/cadastrar-em-lote', 'admin')).toEqual(['users.invite_batch'])
    expect(requiresForPath('/administracao/usuarios', 'admin')).toEqual(['users.view'])
    for (const role of BOOTSTRAP_ROLES.filter((item) => item.slug !== 'admin')) expect(role.grants).not.toContain('users.invite_batch')
  })
})

describe('URL antiga do cadastro em lote (#301)', () => {
  it('a página do tempo do convite redireciona para a nova, para links salvos continuarem abrindo', async () => {
    const { default: nextConfig } = await import('../../../next.config')
    expect(await nextConfig.redirects?.()).toContainEqual({
      source: '/administracao/usuarios/convidar-em-lote',
      destination: '/administracao/usuarios/cadastrar-em-lote',
      permanent: true,
    })
  })
})
