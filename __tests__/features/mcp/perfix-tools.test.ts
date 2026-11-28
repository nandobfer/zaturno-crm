import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

/**
 * Ferramenta `perfix_status` (ZC-72) sobre o módulo real `@nandobfer/integracoes/perfix/server`: lê catálogo, escopos,
 * perfis globais e versão sem os grupos — que leem a sessão (`headers()`) e quebram fora de requisição, como no turno
 * do assistente — e responde 403 sem `integrations.perfix.view`.
 */

vi.mock('@/lib/integrations/runtime', () => ({}))

import { perfixServer } from '@nandobfer/integracoes/perfix/server'
import { McpToolError } from '@/features/mcp/tools/define'
import { perfixTools } from '@/features/mcp/tools/perfix'

const role = { id: 'admin', nome: 'Administrador', slug: 'admin', cor: null, ativo: true, posicao: 1, acessoTotal: true, permissoes: 10, escopos: [] }
const groups = vi.fn(async () => {
  throw new Error('`headers` was called outside a request scope')
})

const tool = perfixTools.find((item) => item.name === 'perfix_status')!
const execute = (auth: ReturnType<typeof buildAuthContext>) => {
  if (tool.kind !== 'custom') throw new Error('perfix_status deveria ser customTool')
  return tool.execute({}, { auth })
}
const viewer = () => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('perfix', { permissoes: ['integrations.perfix.view'] })] }))
const outsider = () => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('outro', { permissoes: ['integrations.landing.view'] })] }))

beforeEach(() => {
  groups.mockClear()
  perfixServer({
    permissionCount: () => 42,
    scopes: () => [{ name: 'empresa', label: 'Empresa', description: 'Só as vinculadas', requires: null }],
    roles: async () => [role],
    groups,
    groupRoles: async () => [],
    signupSettings: { read: async () => ({ defaultRoleId: null, version: 0, roleOptions: [], closedReason: null }), update: async () => ({ defaultRoleId: null, version: 1 }) },
    root: '/nao-existe',
    fetcher: vi.fn(async () => new Response('x', { status: 503 })) as unknown as typeof fetch,
  })
})

describe('perfix_status', () => {
  it('devolve catálogo, escopos, perfis e versão sem ler os grupos (fora de requisição)', async () => {
    const result = (await execute(viewer())) as Record<string, unknown>
    expect(result).toMatchObject({ permissoes: 42, escopos: [{ name: 'empresa' }], perfisGlobais: [{ id: 'admin' }], versao: { pinnedRef: null } })
    expect(result).not.toHaveProperty('empresas')
    expect(groups).not.toHaveBeenCalled()
  })

  it('sem integrations.perfix.view: 403', async () => {
    await expect(execute(outsider())).rejects.toBeInstanceOf(McpToolError)
    await expect(execute(outsider())).rejects.toMatchObject({ status: 403 })
  })
})
