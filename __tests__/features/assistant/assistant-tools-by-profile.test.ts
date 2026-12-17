import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), executeTool: vi.fn(), origin: null as unknown }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext, findActiveCompanyBySlug: vi.fn(async () => null) }))
vi.mock('@/features/mcp/server/tool-executor', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/mcp/server/tool-executor')>()
  return { ...original, executeTool: mocks.executeTool }
})

import { appToolsFor, runAppTool, type TurnIdentity } from '@/features/assistant/server/turn-tools'
import { createAssistantDynamicTurn } from '@/features/assistant/server/dynamic-tools'
import { currentAuditOrigin } from '@/lib/auth/token-principal-store'
import { MCP_TOOLS } from '@/features/mcp/tools'

const identity: TurnIdentity = { userId: '999999999999999999999999', authId: 'auth-1', sessionId: 'abcabcabcabcabcabcabcabc', displayName: 'Agente Titania', companySlug: null, companyId: null }
const policy = { disabledTools: [] as string[], confirmationOverrides: {} as Record<string, boolean> }
const names = (auth: ReturnType<typeof buildAuthContext>, settings = policy) => appToolsFor(auth, settings, identity).map((tool) => tool.name)
const tool = (name: string) => MCP_TOOLS.find((item) => item.name === name)!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.executeTool.mockImplementation(async () => {
    mocks.origin = currentAuditOrigin()
    return { ok: true, status: 200, result: { content: [{ type: 'text', text: '{"ok":true}' }] } }
  })
})

describe('ferramentas do assistente pelo perfil de quem conversa', () => {
  it('a mesma conversa oferece conjuntos diferentes para perfis diferentes', () => {
    const admin = names(buildAuthContext(makeUser(['admin'])))
    const seller = names(buildAuthContext(makeUser(['vendedor'])))
    expect(admin).toContain('usuarios_excluir')
    expect(admin).toContain('auditoria_listar')
    expect(seller).not.toContain('usuarios_excluir')
    expect(seller).not.toContain('auditoria_listar')
    expect(seller.length).toBeLessThan(admin.length)
    // Sem dado de negócio: valem para todos (conta, empresas e a documentação do CRM).
    for (const name of ['conta_resumo', 'empresas_listar_minhas', 'list_app_docs', 'read_app_doc', 'search_app_docs']) expect(seller).toContain(name)
  })

  it('perfil sem nenhuma permissão: só as ferramentas sem dado de negócio', () => {
    expect(names(buildAuthContext(makeUser([])))).toEqual(MCP_TOOLS.filter((item) => item.permissoes.length === 0).map((item) => item.name))
  })

  it('a desligada pelo administrador some do turno mesmo para quem pode', () => {
    expect(names(buildAuthContext(makeUser(['admin'])), { ...policy, disabledTools: ['usuarios_excluir'] })).not.toContain('usuarios_excluir')
  })

  it('o esquema do modelo não tem `confirmar` (a confirmação é o botão do chat) e as irreversíveis pedem confirmação', () => {
    const excluir = appToolsFor(buildAuthContext(makeUser(['admin'])), policy, identity).find((item) => item.name === 'usuarios_excluir')!
    expect(excluir.confirms).toBe(true)
    expect(JSON.stringify(excluir.modelInput)).not.toContain('confirmar')
  })

  it('ajuste "não pedir confirmação" numa irreversível é ignorado no turno (envio e campanha continuam pedindo)', () => {
    const tools = appToolsFor(buildAuthContext(makeUser(['admin'])), { ...policy, confirmationOverrides: { usuarios_excluir: false, campanhas_iniciar: false } }, identity)
    for (const name of ['usuarios_excluir', 'campanhas_iniciar']) expect(tools.find((item) => item.name === name)?.confirms).toBe(true)
  })

  it('chamada sem a permissão é recusada (FORBIDDEN) sem chegar à rota', async () => {
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['vendedor'])))
    const result = await runAppTool(tool('usuarios_excluir'), { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, identity)
    expect(result).toMatchObject({ ok: false, code: 'FORBIDDEN' })
    expect(mocks.executeTool).not.toHaveBeenCalled()
  })

  it('com permissão: o MESMO executor do MCP, como a pessoa, com origem "assistente" + sessão + ferramenta na auditoria', async () => {
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['admin'])))
    const result = await runAppTool(tool('usuarios_excluir'), { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, identity)
    expect(result.ok).toBe(true)
    expect(mocks.executeTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'usuarios_excluir' }), { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', confirmar: true }, expect.anything(), expect.objectContaining({ defaultCompanySlug: null }))
    expect(mocks.origin).toEqual({ canal: 'assistente', sessaoId: identity.sessionId, ferramenta: 'usuarios_excluir' })
  })

  it('ZC-91: pela ferramenta-proxy, a escrita chega ao executor com a ferramenta REAL na origem da auditoria', async () => {
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['admin'])))
    const turn = createAssistantDynamicTurn({ tools: appToolsFor(buildAuthContext(makeUser(['admin'])), policy, identity), servers: [], settings: policy })
    const proxy = turn.metaTools.find((item) => item.name === 'ferramenta_executar')!
    const result = await proxy.run({ nome: 'usuarios_excluir', entrada: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' } })
    expect(result.ok).toBe(true)
    expect(mocks.executeTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'usuarios_excluir' }), { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', confirmar: true }, expect.anything(), expect.anything())
    expect(mocks.origin).toEqual({ canal: 'assistente', sessaoId: identity.sessionId, ferramenta: 'usuarios_excluir' })
    expect(JSON.stringify(mocks.origin)).not.toContain('ferramenta_executar')
  })

  it('o 403 da rota volta como recusa (a rota continua decidindo)', async () => {
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['admin'])))
    mocks.executeTool.mockResolvedValueOnce({ ok: false, status: 403, code: 'FORBIDDEN', result: { content: [{ type: 'text', text: 'FORBIDDEN: Sem permissão' }], isError: true } })
    expect(await runAppTool(tool('clientes_listar'), {}, identity)).toMatchObject({ ok: false, code: 'FORBIDDEN' })
  })
})
