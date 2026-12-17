import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'

/**
 * Ferramentas sob demanda do Agente Assistente (ZC-88) com o catálogo REAL (`MCP_TOOLS`): a busca e a carga só
 * alcançam o que o perfil permite e o administrador não desligou; MCP externo só pelos perfis liberados e conectando
 * só na primeira chamada.
 */

const mocks = vi.hoisted(() => ({
  servers: [] as unknown[],
  connect: vi.fn(),
  callTool: vi.fn(async () => ({ content: [{ type: 'text', text: 'ok' }] })),
  close: vi.fn(async () => undefined),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: vi.fn(), findActiveCompanyBySlug: vi.fn(async () => null) }))
vi.mock('@/features/assistant/server/mcp', async () => {
  const { mcpServerAllowedFor } = await import('@/features/assistant/mcp')
  return {
    connectMcp: mocks.connect,
    headersOf: () => ({}),
    mcpServersFor: async (roleIds: string[]) => (mocks.servers as Array<Parameters<typeof mcpServerAllowedFor>[0] & { enabled: boolean }>).filter((server) => server.enabled && mcpServerAllowedFor(server, roleIds)),
  }
})

import { toolJsonSchema } from '@/features/mcp/tool-json-schema'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { appToolsFor, mcpToolsFor, memoryToolsFor, type TurnIdentity, type TurnTool } from '@/features/assistant/server/turn-tools'
import { screenToolsFor } from '@/features/assistant/server/screen-tools'
import { createAssistantDynamicTurn, screenDomainHint } from '@/features/assistant/server/dynamic-tools'

const identity: TurnIdentity = { userId: '999999999999999999999999', authId: 'auth-1', sessionId: 'abcabcabcabcabcabcabcabc', displayName: 'Agente', companySlug: null, companyId: null }
const policy = { disabledTools: [] as string[], confirmationOverrides: {} as Record<string, boolean> }
const UNAVAILABLE = 'não encontrada ou indisponível para você'

function turnFor(roles: string[], settings = policy, extra: TurnTool[] = []) {
  const auth = buildAuthContext(makeUser(roles))
  const tools = [...appToolsFor(auth, settings, identity), ...memoryToolsFor(settings, identity), ...screenToolsFor(settings, identity, null, () => undefined), ...extra]
  return createAssistantDynamicTurn({ tools, servers: [], persisted: [], settings })
}

const run = async (tool: TurnTool, input: Record<string, unknown>) => JSON.parse((await tool.run(input)).text) as Record<string, unknown>
const meta = (turn: ReturnType<typeof turnFor>, name: string) => turn.metaTools.find((tool) => tool.name === name)!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.servers = []
  mocks.connect.mockImplementation(async () => ({ callTool: mocks.callTool, close: mocks.close }))
})

describe('ferramentas sob demanda com o catálogo real', () => {
  it('a primeira etapa do admin leva só o núcleo e as meta-ferramentas (dezenas, não centenas)', () => {
    const turn = turnFor(['admin'])
    const first = turn.controller.prepareStep().activeTools
    expect(first.length).toBeLessThan(20)
    for (const name of ['conta_resumo', 'empresas_listar_minhas', 'list_app_docs', 'memorias_consultar', 'tela_destacar', 'ferramentas_buscar', 'ferramentas_carregar']) expect(first).toContain(name)
    expect(first).not.toContain('clientes_listar')
    // Catálogo do prompt: domínios do perfil com a quantidade, sem os do núcleo.
    const configuracoes = MCP_TOOLS.filter((tool) => tool.dominio === 'configuracoes').length
    expect(turn.domains.find((domain) => domain.id === 'configuracoes')?.count).toBe(configuracoes)
    expect(turn.domains.map((domain) => domain.id)).not.toContain('geral')
  })

  it('a busca só lista o que o perfil permite, e carregar o proibido dá o mesmo erro do inexistente', async () => {
    const turn = turnFor(['vendedor'])
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'excluir usuário' })) as { encontradas: Array<{ nome: string }> }
    expect(found.encontradas.map((hit) => hit.nome)).not.toContain('usuarios_excluir')
    expect(turn.domains.map((domain) => domain.id)).not.toContain('usuarios')
    const loaded = await run(meta(turn, 'ferramentas_carregar'), { nomes: ['usuarios_excluir', 'ferramenta_que_nao_existe'] })
    expect(loaded).toEqual({ carregadas: [], indisponiveis: [{ nome: 'usuarios_excluir', motivo: UNAVAILABLE }, { nome: 'ferramenta_que_nao_existe', motivo: UNAVAILABLE }] })
    expect(turn.controller.activeNames()).not.toContain('usuarios_excluir')
  })

  it('a desligada pelo administrador não aparece na busca nem carrega', async () => {
    const turn = turnFor(['admin'], { ...policy, disabledTools: ['clientes_listar'] })
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'listar clientes', dominio: 'clientes' })) as { encontradas: Array<{ nome: string }> }
    expect(found.encontradas.length).toBeGreaterThan(0)
    expect(found.encontradas.map((hit) => hit.nome)).not.toContain('clientes_listar')
    expect(await run(meta(turn, 'ferramentas_carregar'), { nomes: ['clientes_listar'] })).toMatchObject({ indisponiveis: [{ nome: 'clientes_listar', motivo: UNAVAILABLE }] })
  })

  it('a busca devolve nome, título, resumo e risco, sem schema, e já ativa os primeiros', async () => {
    const turn = turnFor(['admin'])
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'criar tarefa na agenda' })) as { encontradas: Array<Record<string, unknown>>; carregadas: string[] }
    expect(found.encontradas.length).toBeGreaterThan(0)
    for (const hit of found.encontradas) expect(Object.keys(hit).sort()).toEqual(['nome', 'resumo', 'risco', 'titulo'])
    expect(found.carregadas.length).toBeGreaterThan(0)
    expect(turn.controller.prepareStep().activeTools).toEqual(expect.arrayContaining(found.carregadas))
  })

  it('a busca indexa a descrição completa: termo depois da primeira frase acha a ferramenta', async () => {
    const turn = turnFor(['admin'])
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'classificador_oportunidades', dominio: 'relatorios' })) as { encontradas: Array<{ nome: string; resumo: string }> }
    expect(found.encontradas.map((hit) => hit.nome)).toContain('relatorio_pdf_gerar')
    expect(found.encontradas.find((hit) => hit.nome === 'relatorio_pdf_gerar')!.resumo).not.toContain('classificador_oportunidades')
  })

  it('as meta-ferramentas nunca pedem confirmação, mesmo com o ajuste ligado', () => {
    const turn = turnFor(['admin'], { ...policy, confirmationOverrides: { ferramentas_buscar: true, ferramentas_carregar: true } })
    for (const tool of turn.metaTools) expect(tool.confirms).toBe(false)
  })

  it('as meta-ferramentas têm schema convertível pela regra única', () => {
    const turn = turnFor(['admin'])
    for (const tool of turn.metaTools) expect(toolJsonSchema(tool.modelInput as Parameters<typeof toolJsonSchema>[0])).toMatchObject({ type: 'object' })
  })

  it('a dica da tela aberta aponta o domínio só se a pessoa tiver ferramentas nele', () => {
    const admin = turnFor(['admin'])
    expect(screenDomainHint({ caminho: '/acme/clientes/abc', alvos: [] }, admin.domains)).toContain('Clientes (clientes)')
    expect(screenDomainHint({ caminho: '/acme/inexistente', alvos: [] }, admin.domains)).toBe('')
    const none = turnFor([])
    expect(screenDomainHint({ caminho: '/administracao/auditoria', alvos: [] }, admin.domains)).toContain('(auditoria)')
    expect(screenDomainHint({ caminho: '/administracao/auditoria', alvos: [] }, none.domains)).toBe('')
  })
})

describe('MCP externo sob demanda', () => {
  const server = (roleIds: string[]) => ({
    _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    name: 'ERP',
    slug: 'erp',
    description: 'Pedidos do ERP',
    enabled: true,
    transport: 'http',
    url: 'https://erp.example.com/mcp',
    headers: [],
    confirmations: {},
    roleIds,
    tools: [
      { name: 'pedidos', title: 'Pedidos', description: 'Lista pedidos.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
      { name: 'clientes', title: 'Clientes do ERP', description: 'Lista clientes.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    ],
    toolsSyncedAt: new Date('2026-12-01'),
  })

  it('não conecta no começo do turno; conecta uma vez na primeira chamada e fecha só o que abriu', async () => {
    mocks.servers = [server(['vendedor'])]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    expect(mcp.tools.map((tool) => tool.name)).toEqual(['mcp_erp_pedidos', 'mcp_erp_clientes'])
    expect(mcp.tools[0]!.domain).toBe('mcp:erp')
    expect(mocks.connect).not.toHaveBeenCalled()
    await mcp.tools[0]!.run({})
    await mcp.tools[1]!.run({})
    expect(mocks.connect).toHaveBeenCalledTimes(1)
    expect(mcp.connections()).toBe(1)
    await mcp.close()
    expect(mocks.close).toHaveBeenCalledTimes(1)
  })

  it('sem nenhuma chamada, fechar não abre nem fecha nada', async () => {
    mocks.servers = [server(['vendedor'])]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    await mcp.close()
    expect(mocks.connect).not.toHaveBeenCalled()
    expect(mocks.close).not.toHaveBeenCalled()
  })

  it('conexão pendente que só abre depois do fechamento do turno: é fechada e a chamada não é enviada', async () => {
    mocks.servers = [server(['vendedor'])]
    let resolve: (client: unknown) => void = () => undefined
    mocks.connect.mockImplementation(() => new Promise((done) => (resolve = done)))
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const call = mcp.tools[0]!.run({})
    await mcp.close()
    resolve({ callTool: mocks.callTool, close: mocks.close })
    expect(await call).toMatchObject({ ok: false, code: 'INTERRUPTED' })
    expect(mocks.callTool).not.toHaveBeenCalled()
    expect(mocks.close).toHaveBeenCalledTimes(1)
    expect(await mcp.tools[1]!.run({})).toMatchObject({ ok: false, code: 'INTERRUPTED' })
    expect(mocks.connect).toHaveBeenCalledTimes(1)
  })

  it('cancelamento do turno: a conexão recebe o sinal e nada é chamado depois de Parar', async () => {
    mocks.servers = [server(['vendedor'])]
    const stop = new AbortController()
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false, signal: stop.signal })
    await mcp.tools[0]!.run({})
    expect(mocks.connect).toHaveBeenCalledWith(expect.anything(), stop.signal)
    expect(mocks.callTool).toHaveBeenCalledWith(expect.objectContaining({ options: expect.objectContaining({ signal: stop.signal }) }))
    stop.abort()
    expect(await mcp.tools[1]!.run({})).toMatchObject({ ok: false, code: 'INTERRUPTED' })
    expect(mocks.callTool).toHaveBeenCalledTimes(1)
  })

  it('servidor fora do ar: a chamada volta indisponível, sem derrubar o turno', async () => {
    mocks.servers = [server(['vendedor'])]
    mocks.connect.mockRejectedValue(new Error('timeout'))
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    expect(await mcp.tools[0]!.run({})).toMatchObject({ ok: false, code: 'MCP_UNAVAILABLE' })
  })

  it('o servidor não liberado para os perfis da pessoa não entra na busca', async () => {
    mocks.servers = [server(['gerente'])]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const turn = turnFor(['vendedor'], policy, mcp.tools)
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'pedidos do ERP' })) as { encontradas: Array<{ nome: string }> }
    expect(found.encontradas.map((hit) => hit.nome)).not.toContain('mcp_erp_pedidos')
  })

  it('a busca indexa a descrição sincronizada inteira: termo depois do caractere 1.000 acha a ferramenta', async () => {
    const longo = server(['vendedor'])
    const description = `Lista os pedidos do ERP. ${'Detalhes gerais do pedido e do faturamento. '.repeat(30)}Operação interna: op_faturar_lote_zc88.`
    expect(description.indexOf('op_faturar_lote_zc88')).toBeGreaterThan(1000)
    longo.tools = [{ ...longo.tools[0]!, description }]
    mocks.servers = [longo]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    expect(mcp.tools[0]!.description).not.toContain('op_faturar_lote_zc88')
    const auth = buildAuthContext(makeUser(['vendedor']))
    const turn = createAssistantDynamicTurn({ tools: [...appToolsFor(auth, policy, identity), ...mcp.tools], servers: mcp.servers, persisted: [], settings: policy })
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'op_faturar_lote_zc88', dominio: 'mcp:erp' })) as { encontradas: Array<{ nome: string; resumo: string }> }
    expect(found.encontradas.map((hit) => hit.nome)).toEqual(['mcp_erp_pedidos'])
    expect(found.encontradas[0]!.resumo).toBe('Lista os pedidos do ERP.')
  })

  it('liberado: entra na busca e no catálogo de domínios com o nome do servidor', async () => {
    mocks.servers = [server(['vendedor'])]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const auth = buildAuthContext(makeUser(['vendedor']))
    const turn = createAssistantDynamicTurn({ tools: [...appToolsFor(auth, policy, identity), ...mcp.tools], servers: mcp.servers, persisted: [], settings: policy })
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'pedidos', dominio: 'mcp:erp' })) as { encontradas: Array<{ nome: string }> }
    expect(found.encontradas.map((hit) => hit.nome)).toContain('mcp_erp_pedidos')
    expect(turn.domains.at(-1)).toMatchObject({ id: 'mcp:erp', label: 'ERP', count: 2 })
    expect(mocks.connect).not.toHaveBeenCalled()
  })
})
