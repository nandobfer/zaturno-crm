import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * `POST /api/mcp` (ZC-19): token pessoal → contexto do dono → ferramentas que espelham as rotas. Cobre 401/403 do
 * token, `initialize`, `tools/list` filtrado (permissão e escopo do token), leitura e escrita com sucesso, recusa
 * por falta de permissão, empresa fora do acesso (404 genérica), token somente leitura e domínio, limite de uso e a
 * origem `mcp` vista pela operação executada.
 */

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  ctx: { current: null as unknown },
  listClients: vi.fn(),
  createTask: vi.fn(),
  rate: vi.fn(),
  archiveMemory: vi.fn(),
  callLog: vi.fn(),
  originSeen: [] as unknown[],
}))

vi.mock('@/features/mcp/services/personal-tokens', () => ({ authenticatePersonalToken: mocks.authenticate }))
vi.mock('@/lib/auth/server', async () => {
  const { AuthorizationError } = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  const { buildCompanyContext } = await vi.importActual<typeof import('@/lib/auth/context')>('@/lib/auth/context')
  return {
    getAuthContext: async () => {
      if (!mocks.ctx.current) throw new AuthorizationError(401)
      return mocks.ctx.current
    },
    requireCompany: async (slug: string) => {
      const company = { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', slug: 'acme', nome: 'Acme', cores: { primaria: '#0B57C4' }, logoKey: null }
      const ctx = slug === 'acme' ? buildCompanyContext(mocks.ctx.current as never, company) : null
      if (!ctx) throw new AuthorizationError(404)
      return ctx
    },
  }
})
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: vi.fn() }))
vi.mock('@/features/mcp/server/rate-limit', () => ({ consumeRateLimit: mocks.rate }))
vi.mock('@/features/mcp/server/call-log', () => ({ recordMcpCall: mocks.callLog }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({
  Company: {
    findOne: () => ({ select: () => ({ lean: async () => ({ _id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }) }) }),
    find: () => ({ select: () => ({ sort: () => ({ lean: async () => [{ _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', slug: 'acme', nome: 'Acme' }, { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', slug: 'beta', nome: 'Beta' }] }) }) }),
  },
}))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/clients/services/client-service', () => ({ listClients: mocks.listClients, createClient: vi.fn() }))
vi.mock('@/features/clients/services/memory-service', () => ({ archiveMemory: mocks.archiveMemory }))
vi.mock('@/features/tasks/services/task-service', async () => {
  const { currentAuditOrigin } = await vi.importActual<typeof import('@/lib/auth/token-principal-store')>('@/lib/auth/token-principal-store')
  return {
    listTasks: vi.fn(),
    createTask: async (...args: unknown[]) => {
      mocks.originSeen.push(currentAuditOrigin())
      return mocks.createTask(...args)
    },
  }
})

import { POST, GET } from '@/app/api/mcp/route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser, vinculo, IDS } from '../../helpers/auth'

const token = { id: 'tok-1', userId: IDS.user, authId: 'auth-1', prefixo: 'ztn_AbCd1234', acesso: 'escrita', dominios: [] as string[] }
const owner = (permissoes: string[], empresas = [vinculo(IDS.companyA, [IDS.branch1])]) =>
  buildAuthContext(makeUser([], empresas, { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes, escopos: [] })] }))
const FULL = ['profile.api_token.view', 'clients.view', 'clients.memories', 'agenda.own']

const rpc = (body: unknown, authorization = 'Bearer ztn_valor') =>
  POST(new NextRequest('http://localhost/api/mcp', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization } }))
const call = async (name: string, args: Record<string, unknown>) => {
  const res = await rpc({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } })
  const json = await res.json()
  return json.result as { content: Array<{ text: string }>; isError?: boolean }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.originSeen.length = 0
  mocks.authenticate.mockResolvedValue({ status: 'ok', token: { ...token } })
  mocks.ctx.current = owner(FULL)
  mocks.rate.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 })
  mocks.listClients.mockResolvedValue({ items: [{ id: 'c1', nome: 'Transportes Exemplo' }], nextCursor: null })
  mocks.createTask.mockResolvedValue({ id: 't1', titulo: 'Ligar' })
  mocks.archiveMemory.mockResolvedValue({ arquivada: true })
})

describe('POST /api/mcp — autenticação do token', () => {
  it('sem token ou inválido: 401 com WWW-Authenticate', async () => {
    mocks.authenticate.mockResolvedValue({ status: 'invalid' })
    const res = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, '')
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toContain('Bearer')
  })

  it('revogado e expirado: 403', async () => {
    mocks.authenticate.mockResolvedValue({ status: 'revoked' })
    expect((await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize' })).status).toBe(403)
    mocks.authenticate.mockResolvedValue({ status: 'expired' })
    expect((await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize' })).status).toBe(403)
  })

  it('dono sem a permissão de usar tokens: 403; dono inativo: 401', async () => {
    mocks.ctx.current = owner(['clients.view'])
    expect((await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize' })).status).toBe(403)
    mocks.ctx.current = null
    expect((await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize' })).status).toBe(401)
  })

  it('JSON inválido: 400; GET: 405', async () => {
    const res = await POST(new NextRequest('http://localhost/api/mcp', { method: 'POST', body: '{', headers: { authorization: 'Bearer ztn_valor' } }))
    expect(res.status).toBe(400)
    expect((await GET()).status).toBe(405)
  })
})

describe('POST /api/mcp — ferramentas', () => {
  it('initialize e tools/list mostram só o que a pessoa pode usar', async () => {
    const init = await (await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json()
    expect(init.result.serverInfo.name).toBe('zaturno')
    const list = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
    const names = (list.result.tools as Array<{ name: string }>).map((tool) => tool.name)
    expect(names).toEqual(expect.arrayContaining(['clientes_listar', 'tarefas_criar', 'list_app_docs', 'conta_resumo']))
    expect(names).not.toContain('campanhas_iniciar')
    expect(names).not.toContain('usuarios_criar')
  })

  it('tools/list respeita token somente leitura e domínios', async () => {
    mocks.authenticate.mockResolvedValue({ status: 'ok', token: { ...token, acesso: 'leitura', dominios: ['clientes'] } })
    const list = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
    const names = (list.result.tools as Array<{ name: string }>).map((tool) => tool.name)
    expect(names).toContain('clientes_listar')
    expect(names).toContain('read_app_doc')
    expect(names).not.toContain('clientes_criar')
    expect(names).not.toContain('tarefas_listar')
  })

  it('leitura com sucesso: a rota recebe a empresa do slug e o resultado volta como texto', async () => {
    const result = await call('clientes_listar', { empresa: 'acme', busca: 'transp' })
    expect(result.isError).toBeUndefined()
    expect(JSON.parse(result.content[0]!.text)).toMatchObject({ items: [{ nome: 'Transportes Exemplo' }] })
    const [companyCtx, query] = mocks.listClients.mock.calls[0]!
    expect(companyCtx.companyId).toBe(IDS.companyA)
    expect(query).toMatchObject({ busca: 'transp' })
    expect(mocks.callLog).toHaveBeenCalledWith(expect.objectContaining({ ferramenta: 'clientes_listar', ok: true, companyId: IDS.companyA }))
  })

  it('escrita com sucesso, executada com a origem mcp (token e ferramenta) para a auditoria', async () => {
    const result = await call('tarefas_criar', { empresa: 'acme', titulo: 'Ligar para o cliente', clientId: 'eeeeeeeeeeeeeeeeeeeeeeee', prazo: '2026-11-30' })
    expect(result.isError).toBeUndefined()
    expect(mocks.createTask.mock.calls[0]![1]).toMatchObject({ titulo: 'Ligar para o cliente', prazo: '2026-11-30' })
    expect(mocks.originSeen[0]).toEqual({ canal: 'mcp', tokenId: 'tok-1', tokenPrefixo: 'ztn_AbCd1234', ferramenta: 'tarefas_criar' })
  })

  it('sem a permissão da operação: erro de autorização na ferramenta, sem executar', async () => {
    mocks.ctx.current = owner(['profile.api_token.view', 'clients.view'])
    const result = await call('tarefas_criar', { empresa: 'acme', titulo: 'Ligar', clientId: 'eeeeeeeeeeeeeeeeeeeeeeee', prazo: '2026-11-30' })
    expect(result.isError).toBe(true)
    expect(result.content[0]!.text).toMatch(/^FORBIDDEN/)
    expect(mocks.createTask).not.toHaveBeenCalled()
  })

  it('empresa fora do acesso: a mesma 404 genérica', async () => {
    const result = await call('clientes_listar', { empresa: 'outra-empresa' })
    expect(result.isError).toBe(true)
    expect(result.content[0]!.text).toMatch(/^NOT_FOUND: Não encontrado/)
    expect(mocks.listClients).not.toHaveBeenCalled()
  })

  it('sem empresa e com várias acessíveis: pede o slug listando as disponíveis', async () => {
    mocks.ctx.current = owner(FULL, [vinculo(IDS.companyA), vinculo(IDS.companyB)])
    const result = await call('clientes_listar', {})
    expect(result.isError).toBe(true)
    expect(result.content[0]!.text).toContain('acme (Acme), beta (Beta)')
  })

  it('token somente leitura recusa escrita (TOKEN_SCOPE) e não executa', async () => {
    mocks.authenticate.mockResolvedValue({ status: 'ok', token: { ...token, acesso: 'leitura' } })
    const result = await call('tarefas_criar', { empresa: 'acme', titulo: 'Ligar', clientId: 'eeeeeeeeeeeeeeeeeeeeeeee', prazo: '2026-11-30' })
    expect(result.isError).toBe(true)
    expect(result.content[0]!.text).toMatch(/^TOKEN_SCOPE/)
    expect(mocks.createTask).not.toHaveBeenCalled()
  })

  it('domínio fora do token é recusado', async () => {
    mocks.authenticate.mockResolvedValue({ status: 'ok', token: { ...token, dominios: ['agenda'] } })
    const result = await call('clientes_listar', { empresa: 'acme' })
    expect(result.content[0]!.text).toMatch(/^TOKEN_SCOPE/)
  })

  it('limite de uso por token: RATE_LIMITED', async () => {
    mocks.rate.mockResolvedValue({ allowed: false, retryAfterSeconds: 12 })
    const result = await call('clientes_listar', { empresa: 'acme' })
    expect(result.content[0]!.text).toContain('RATE_LIMITED')
    expect(result.content[0]!.text).toContain('12 s')
    expect(mocks.listClients).not.toHaveBeenCalled()
  })

  it('ferramenta destrutiva exige confirmar: true; sem ele não executa, com ele executa sem repassar o campo à rota', async () => {
    const args = { empresa: 'acme', id: 'eeeeeeeeeeeeeeeeeeeeeeee', memoryId: 'ffffffffffffffffffffffff' }
    const refused = await call('clientes_memoria_excluir', args)
    expect(refused.isError).toBe(true)
    expect(refused.content[0]!.text).toMatch(/^INVALID_INPUT/)
    expect(refused.content[0]!.text).toContain('confirmar')
    expect(mocks.archiveMemory).not.toHaveBeenCalled()
    expect((await call('clientes_memoria_excluir', { ...args, confirmar: false })).isError).toBe(true)
    const done = await call('clientes_memoria_excluir', { ...args, confirmar: true })
    expect(done.isError).toBeUndefined()
    expect(mocks.archiveMemory).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(mocks.archiveMemory.mock.calls[0]!.slice(1))).not.toContain('confirmar')
  })

  it('o descritor da destrutiva traz confirmar obrigatório e destructiveHint', async () => {
    const list = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
    const tool = (list.result.tools as Array<{ name: string; inputSchema: { required?: string[] }; annotations: { destructiveHint?: boolean } }>).find((item) => item.name === 'clientes_memoria_excluir')!
    expect(tool.inputSchema.required).toContain('confirmar')
    expect(tool.annotations.destructiveHint).toBe(true)
  })

  it('token restrito a um domínio não vê nem chama membros e filiais da empresa (domínio equipe)', async () => {
    mocks.authenticate.mockResolvedValue({ status: 'ok', token: { ...token, dominios: ['agenda'] } })
    const list = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
    const names = (list.result.tools as Array<{ name: string }>).map((tool) => tool.name)
    expect(names).not.toContain('empresa_membros_listar')
    expect(names).not.toContain('empresa_filiais_listar')
    expect(names).toContain('conta_resumo')
    expect((await call('empresa_membros_listar', { empresa: 'acme' })).content[0]!.text).toMatch(/^TOKEN_SCOPE/)
  })

  it('falha ao contar o limite de uso: erro genérico, sem a mensagem interna e sem executar', async () => {
    mocks.rate.mockRejectedValue(new Error('MongoServerSelectionError: connect ECONNREFUSED 10.0.0.5:27017'))
    const result = await call('clientes_listar', { empresa: 'acme' })
    expect(result.isError).toBe(true)
    expect(result.content[0]!.text).toMatch(/^INTERNAL/)
    expect(result.content[0]!.text).not.toContain('ECONNREFUSED')
    expect(mocks.listClients).not.toHaveBeenCalled()
  })

  it('entrada inválida e ferramenta desconhecida', async () => {
    expect((await call('tarefas_criar', { empresa: 'acme', titulo: 'x' })).content[0]!.text).toMatch(/^INVALID_INPUT/)
    expect((await call('nao_existe', {})).isError).toBe(true)
  })
})
