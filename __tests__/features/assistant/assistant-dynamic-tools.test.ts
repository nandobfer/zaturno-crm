import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'

/**
 * Ferramentas sob demanda do Agente Assistente (ZC-88; lista fixa com proxy na ZC-91) com o catálogo REAL (`MCP_TOOLS`):
 * a busca e a execução pela proxy só alcançam o que o perfil permite e o administrador não desligou; MCP externo só pelos perfis liberados e conectando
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
import { appModelInput, appToolsFor, mcpToolsFor, memoryToolsFor, type TurnIdentity, type TurnTool } from '@/features/assistant/server/turn-tools'
import { screenToolsFor } from '@/features/assistant/server/screen-tools'
import type { z } from 'zod'
import { budgetedSearchResult, createAssistantDynamicTurn, SCHEMA_MAX_PARTS, schemaParts, screenDomainOf, turnToolSchema } from '@/features/assistant/server/dynamic-tools'

const identity: TurnIdentity = { userId: '999999999999999999999999', authId: 'auth-1', sessionId: 'abcabcabcabcabcabcabcabc', displayName: 'Agente', companySlug: null, companyId: null }
const policy = { disabledTools: [] as string[], confirmationOverrides: {} as Record<string, boolean> }
const UNAVAILABLE = { erro: 'TOOL_UNAVAILABLE: ferramenta não encontrada ou indisponível para você.' }

function turnFor(roles: string[], settings = policy, extra: TurnTool[] = [], screenPath: string | null = null) {
  const auth = buildAuthContext(makeUser(roles))
  const tools = [...appToolsFor(auth, settings, identity), ...memoryToolsFor(settings, identity), ...screenToolsFor(settings, identity, null, () => undefined), ...extra]
  return createAssistantDynamicTurn({ tools, servers: [], settings, screenPath })
}

const run = async (tool: TurnTool, input: Record<string, unknown>) => JSON.parse((await tool.run(input)).text) as Record<string, unknown>
const meta = (turn: ReturnType<typeof turnFor>, name: string) => turn.metaTools.find((tool) => tool.name === name)!
type Found = { encontradas: Array<{ nome: string; resumo: string; esquema: Record<string, unknown> } & Record<string, unknown>> }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.servers = []
  mocks.connect.mockImplementation(async () => ({ callTool: mocks.callTool, close: mocks.close }))
})

describe('ferramentas sob demanda com o catálogo real (ZC-91: lista fixa + proxy)', () => {
  it('a lista do admin é o núcleo + busca + proxy (dezenas, não centenas), sem ferramenta de domínio', () => {
    const turn = turnFor(['admin'])
    expect(turn.coreNames.length).toBeLessThan(20)
    for (const name of ['conta_resumo', 'empresas_listar_minhas', 'list_app_docs', 'memorias_consultar', 'tela_consultar', 'tela_destacar', 'ferramentas_buscar', 'ferramenta_executar']) expect(turn.coreNames).toContain(name)
    expect(turn.coreNames.slice(-2)).toEqual(['ferramentas_buscar', 'ferramenta_executar'])
    expect(turn.coreNames).not.toContain('clientes_listar')
    const configuracoes = MCP_TOOLS.filter((tool) => tool.dominio === 'configuracoes').length
    expect(turn.domains.find((domain) => domain.id === 'configuracoes')?.count).toBe(configuracoes)
    expect(turn.domains.map((domain) => domain.id)).not.toContain('geral')
    expect(turn.promptBlock).toContain('ferramenta_executar')
    expect(turn.promptBlock).not.toContain('clientes_listar')
  })

  it('a busca só lista o que o perfil permite, e executar o proibido dá o mesmo erro do inexistente', async () => {
    const turn = turnFor(['vendedor'])
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'excluir usuário' })) as Found
    expect(found.encontradas.map((hit) => hit.nome)).not.toContain('usuarios_excluir')
    expect(turn.domains.map((domain) => domain.id)).not.toContain('usuarios')
    const proibida = await run(meta(turn, 'ferramenta_executar'), { nome: 'usuarios_excluir', entrada: {} })
    const inexistente = await run(meta(turn, 'ferramenta_executar'), { nome: 'ferramenta_que_nao_existe', entrada: {} })
    expect(proibida).toEqual(UNAVAILABLE)
    expect(inexistente).toEqual(UNAVAILABLE)
    expect(turn.resolve('usuarios_excluir')).toBeNull()
  })

  it('a desligada pelo administrador não aparece na busca nem executa', async () => {
    const turn = turnFor(['admin'], { ...policy, disabledTools: ['clientes_listar'] })
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'listar clientes', dominio: 'clientes' })) as Found
    expect(found.encontradas.length).toBeGreaterThan(0)
    expect(found.encontradas.map((hit) => hit.nome)).not.toContain('clientes_listar')
    expect(await run(meta(turn, 'ferramenta_executar'), { nome: 'clientes_listar', entrada: {} })).toEqual(UNAVAILABLE)
  })

  it('a busca devolve nome, título, resumo, risco e o esquema de entrada pela regra única, sem confirmar', async () => {
    const turn = turnFor(['admin'])
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'excluir contato do cliente' })) as Found
    expect(found.encontradas.length).toBeGreaterThan(0)
    expect(found.encontradas.length).toBeLessThanOrEqual(6)
    for (const hit of found.encontradas) expect(Object.keys(hit).sort()).toEqual(['esquema', 'nome', 'resumo', 'risco', 'titulo'])
    const excluir = found.encontradas.find((hit) => hit.nome === 'clientes_contato_excluir')!
    const tool = MCP_TOOLS.find((item) => item.name === 'clientes_contato_excluir')!
    expect(tool.risco).toBe('destructive')
    expect(excluir.esquema).toEqual(toolJsonSchema(appModelInput(tool)))
    expect(JSON.stringify(excluir.esquema)).not.toContain('confirmar')
  })

  it('a busca dá preferência ao domínio da tela aberta, sem avisar o modelo', async () => {
    const consulta = { consulta: 'listar' }
    const semTela = (await run(meta(turnFor(['admin']), 'ferramentas_buscar'), consulta)) as Found
    const naCampanha = (await run(meta(turnFor(['admin'], policy, [], '/acme/campanhas'), 'ferramentas_buscar'), consulta)) as Found
    expect(naCampanha.encontradas[0]!.nome).toMatch(/^campanhas_/)
    expect(semTela.encontradas[0]!.nome).not.toMatch(/^campanhas_/)
    expect(JSON.stringify(naCampanha)).not.toContain('tela')
  })

  it('executar valida a entrada pelo Zod da ferramenta real: INVALID_INPUT com campos e esquema', async () => {
    const turn = turnFor(['admin'])
    const result = await meta(turn, 'ferramenta_executar').run({ nome: 'clientes_contato_excluir', entrada: { id: 5 } })
    expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    const parsed = JSON.parse(result.text) as { campos: Array<{ campo: string }>; esquema: Record<string, unknown> }
    expect(parsed.campos.map((item) => item.campo)).toContain('id')
    expect(parsed.esquema).toMatchObject({ type: 'object' })
    expect(turn.metrics()).toEqual({ buscas: 0, execucoes: 1, execucoesInvalidas: 1 })
  })

  it('executar chama a ferramenta REAL pelo caminho informado, com a entrada recebida', async () => {
    const executed: Array<[string, unknown]> = []
    const auth = buildAuthContext(makeUser(['admin']))
    const tools = appToolsFor(auth, policy, identity)
    const turn = createAssistantDynamicTurn({ tools, servers: [], settings: policy, execute: async (tool, args) => (executed.push([tool.name, args]), { ok: true, code: null, text: '"ok"' }) })
    expect(await meta(turn, 'ferramenta_executar').run({ nome: 'clientes_listar', entrada: { busca: 'Ana' } })).toMatchObject({ ok: true })
    expect(executed).toEqual([['clientes_listar', { busca: 'Ana' }]])
  })

  it('a busca indexa a descrição completa: termo depois da primeira frase acha a ferramenta', async () => {
    const turn = turnFor(['admin'])
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'classificador_oportunidades', dominio: 'relatorios' })) as Found
    expect(found.encontradas.map((hit) => hit.nome)).toContain('relatorio_pdf_gerar')
    expect(found.encontradas.find((hit) => hit.nome === 'relatorio_pdf_gerar')!.resumo).not.toContain('classificador_oportunidades')
  })

  it('as meta-ferramentas nunca pedem confirmação, mesmo com o ajuste ligado', () => {
    const turn = turnFor(['admin'], { ...policy, confirmationOverrides: { ferramentas_buscar: true, ferramenta_executar: true } })
    for (const tool of turn.metaTools) expect(tool.confirms).toBe(false)
  })

  it('as meta-ferramentas têm schema convertível pela regra única', () => {
    const turn = turnFor(['admin'])
    for (const tool of turn.metaTools) expect(toolJsonSchema(tool.modelInput as Parameters<typeof toolJsonSchema>[0])).toMatchObject({ type: 'object' })
  })

  it('o domínio da tela vem do segundo segmento do caminho', () => {
    expect(screenDomainOf('/acme/clientes/abc')).toBe('clientes')
    expect(screenDomainOf('/administracao/auditoria')).toBe('auditoria')
    expect(screenDomainOf('/acme/inexistente')).toBeNull()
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
    const turn = createAssistantDynamicTurn({ tools: [...appToolsFor(auth, policy, identity), ...mcp.tools], servers: mcp.servers, settings: policy })
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'op_faturar_lote_zc88', dominio: 'mcp:erp' })) as { encontradas: Array<{ nome: string; resumo: string }> }
    expect(found.encontradas.map((hit) => hit.nome)).toEqual(['mcp_erp_pedidos'])
    expect(found.encontradas[0]!.resumo).toBe('Lista os pedidos do ERP.')
  })

  it('liberado: entra na busca e no catálogo de domínios com o nome do servidor', async () => {
    mocks.servers = [server(['vendedor'])]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const auth = buildAuthContext(makeUser(['vendedor']))
    const turn = createAssistantDynamicTurn({ tools: [...appToolsFor(auth, policy, identity), ...mcp.tools], servers: mcp.servers, settings: policy })
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'pedidos', dominio: 'mcp:erp' })) as { encontradas: Array<{ nome: string }> }
    expect(found.encontradas.map((hit) => hit.nome)).toContain('mcp_erp_pedidos')
    expect(turn.domains.at(-1)).toMatchObject({ id: 'mcp:erp', label: 'ERP', count: 2 })
    expect(mocks.connect).not.toHaveBeenCalled()
  })

  it('F3: esquema sincronizado enorme não corta o JSON da busca: a resposta cabe no orçamento e avisa o que ficou sem esquema', async () => {
    const huge = server(['vendedor'])
    const properties = Object.fromEntries(Array.from({ length: 60 }, (_, index) => [`campo_${index}`, { type: 'string', description: `Pedidos do ERP, campo ${index}. ${'detalhe '.repeat(100)}` }]))
    huge.tools = [
      { name: 'pedidos', title: 'Pedidos', description: 'Lista pedidos do ERP.', inputSchema: { type: 'object', properties }, annotations: { readOnlyHint: true } },
      { name: 'clientes', title: 'Clientes do ERP', description: 'Lista pedidos e clientes do ERP.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    ]
    // Outra sincronização: o esquema guardado por processo muda de chave (como numa ressincronização real).
    huge.toolsSyncedAt = new Date('2026-12-17')
    mocks.servers = [huge]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    expect(JSON.stringify(mcp.tools[0]!.modelInput).length).toBeGreaterThan(30_000)
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const result = await meta(turn, 'ferramentas_buscar').run({ consulta: 'pedidos do ERP', dominio: 'mcp:erp' })
    expect(result.text.length).toBeLessThan(30_000)
    expect(result.text).not.toContain('[resultado cortado')
    const parsed = JSON.parse(result.text) as Found
    const pedidos = parsed.encontradas.find((hit) => hit.nome === 'mcp_erp_pedidos')!
    expect(pedidos).toMatchObject({ esquema: null, aviso: expect.stringContaining('por partes') })
    expect(parsed.encontradas.find((hit) => hit.nome === 'mcp_erp_clientes')).toMatchObject({ esquema: { type: 'object' } })
  })

  it('F8: esquema maior que o teto é lido por partes pela própria busca (pelo nome), cada parte válida e somando o esquema inteiro', async () => {
    const huge = server(['vendedor'])
    const properties = Object.fromEntries(Array.from({ length: 60 }, (_, index) => [`campo_${index}`, { type: 'string', description: `Campo ${index}. ${'detalhe '.repeat(100)}` }]))
    huge.tools = [{ name: 'pedidos', title: 'Pedidos', description: 'Lista pedidos do ERP.', inputSchema: { type: 'object', properties, required: ['campo_0', 'campo_59'] }, annotations: { readOnlyHint: true } }]
    huge.toolsSyncedAt = new Date('2026-12-18')
    mocks.servers = [huge]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const search = meta(turn, 'ferramentas_buscar')
    const first = JSON.parse((await search.run({ nome: 'mcp_erp_pedidos' })).text) as Found & { aviso: string }
    const total = first.encontradas[0]!.totalPartes as number
    expect(total).toBeGreaterThan(1)
    const seen: Record<string, unknown> = {}
    const required: string[] = []
    for (let parte = 1; parte <= total; parte++) {
      const result = await search.run({ nome: 'mcp_erp_pedidos', parte })
      expect(result.text.length).toBeLessThan(30_000)
      const page = (JSON.parse(result.text) as Found).encontradas[0]!
      expect(page).toMatchObject({ nome: 'mcp_erp_pedidos', parte, totalPartes: total, esquema: { type: 'object' } })
      Object.assign(seen, (page.esquema as { properties: Record<string, unknown> }).properties)
      required.push(...((page.esquema as { required?: string[] }).required ?? []))
    }
    expect(seen).toEqual(properties)
    expect(required.sort()).toEqual(['campo_0', 'campo_59'])
    // Nome proibido ou inexistente: o mesmo vazio, sem revelar nada.
    expect(JSON.parse((await search.run({ nome: 'usuarios_excluir' })).text)).toEqual(JSON.parse((await search.run({ nome: 'nao_existe' })).text))
  })

  it('F8: uma única propriedade maior que o teto vem em trechos reconstituíveis, sem nenhuma resposta truncada', async () => {
    const huge = server(['vendedor'])
    const opcoes = Array.from({ length: 900 }, (_, index) => `opcao "${index}" com texto ${'longo '.repeat(6)}`)
    const inputSchema = { type: 'object', properties: { tipo: { type: 'string', enum: opcoes, description: 'Tipo do pedido' } }, required: ['tipo'] }
    expect(JSON.stringify(inputSchema).length).toBeGreaterThan(30_000)
    huge.tools = [{ name: 'pedidos', title: 'Pedidos', description: 'Lista pedidos do ERP.', inputSchema, annotations: { readOnlyHint: true } }]
    huge.toolsSyncedAt = new Date('2026-12-19')
    mocks.servers = [huge]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const search = meta(turn, 'ferramentas_buscar')
    const first = JSON.parse((await search.run({ nome: 'mcp_erp_pedidos' })).text) as Found
    const total = first.encontradas[0]!.totalPartes as number
    expect(total).toBeGreaterThan(1)
    let text = ''
    for (let parte = 1; parte <= total; parte++) {
      const result = await search.run({ nome: 'mcp_erp_pedidos', parte })
      expect(result.text.length).toBeLessThan(30_000)
      expect(result.text).not.toContain('[resultado cortado')
      const page = (JSON.parse(result.text) as Found & { aviso: string }).encontradas[0]!
      expect(Object.keys(page.esquema!)).toEqual(['trecho'])
      text += (page.esquema as { trecho: string }).trecho
    }
    expect(JSON.parse(text)).toEqual(turnToolSchema(mcp.tools[0]!))
  })

  it('F10: esquema grande sem propriedades fixas (só additionalProperties) é lido pelo nome em trechos que reconstituem o original', async () => {
    const huge = server(['vendedor'])
    const opcoes = Array.from({ length: 900 }, (_, index) => `valor ${index} ${'longo '.repeat(6)}`)
    // Sem `properties`: o normalizador do MCP preenche `properties: {}`.
    const inputSchema = { type: 'object', additionalProperties: { type: 'string', enum: opcoes } }
    huge.tools = [{ name: 'atributos', title: 'Atributos', description: 'Grava atributos livres do ERP.', inputSchema, annotations: { readOnlyHint: true } }]
    huge.toolsSyncedAt = new Date('2026-12-20')
    mocks.servers = [huge]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const original = turnToolSchema(mcp.tools[0]!)
    expect(JSON.stringify(original).length).toBeGreaterThan(30_000)
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const search = meta(turn, 'ferramentas_buscar')
    const first = JSON.parse((await search.run({ nome: 'mcp_erp_atributos' })).text) as Found
    const total = first.encontradas[0]!.totalPartes as number
    expect(total).toBeGreaterThan(1)
    let text = ''
    for (let parte = 1; parte <= total; parte++) {
      const result = await search.run({ nome: 'mcp_erp_atributos', parte })
      expect(result.text.length).toBeLessThan(30_000)
      text += ((JSON.parse(result.text) as Found).encontradas[0]!.esquema as { trecho: string }).trecho
    }
    expect(JSON.parse(text)).toEqual(original)
  })

  it('F11: o total de partes anunciado nunca passa do máximo aceito pelo contrato de `parte`; a parte 101 é recusada pelo contrato', async () => {
    const search = (turn: ReturnType<typeof createAssistantDynamicTurn>) => turn.metaTools.find((item) => item.name === 'ferramentas_buscar')!
    const huge = server(['vendedor'])
    // ~2,5 milhões de caracteres em additionalProperties: precisaria de mais de 100 partes.
    const opcoes = Array.from({ length: 50_000 }, (_, index) => `valor ${index} ${'longo '.repeat(6)}`)
    huge.tools = [{ name: 'enorme', title: 'Enorme', description: 'Grava atributos enormes do ERP.', inputSchema: { type: 'object', additionalProperties: { type: 'string', enum: opcoes } }, annotations: { readOnlyHint: true } }]
    huge.toolsSyncedAt = new Date('2026-12-21')
    mocks.servers = [huge]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    expect(JSON.stringify(turnToolSchema(mcp.tools[0]!)).length).toBeGreaterThan(2_400_000)
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const tool = search(turn)
    // Contrato: `parte` vai de 1 a SCHEMA_MAX_PARTS (100).
    expect(SCHEMA_MAX_PARTS).toBe(100)
    expect((tool.modelInput as z.ZodType).safeParse({ nome: 'mcp_erp_enorme', parte: 101 }).success).toBe(false)
    expect((tool.modelInput as z.ZodType).safeParse({ nome: 'mcp_erp_enorme', parte: 100 }).success).toBe(true)
    expect((turnToolSchema(tool) as { properties: { parte: { maximum: number } } }).properties.parte.maximum).toBe(SCHEMA_MAX_PARTS)
    // A leitura pelo nome não anuncia mais partes do que o contrato aceita: avisa que não dá para ler.
    const byName = JSON.parse((await tool.run({ nome: 'mcp_erp_enorme' })).text) as Found & { aviso: string }
    expect(byName.encontradas).toEqual([])
    expect(byName.aviso).toContain('grande demais para ser lido')
    // A busca também não orienta a ler por partes.
    const listed = (JSON.parse((await tool.run({ consulta: 'atributos enormes do ERP', dominio: 'mcp:erp' })).text) as Found).encontradas.find((hit) => hit.nome === 'mcp_erp_enorme')!
    expect(listed).toMatchObject({ esquema: null, aviso: expect.stringContaining('grande demais para ser lido') })
  })

  it('F12: busca com muitas propriedades fixas e um additionalProperties enorme serializa em custo linear, não por propriedade', async () => {
    const huge = server(['vendedor'])
    const properties = Object.fromEntries(Array.from({ length: 4_000 }, (_, index) => [`c${index}`, { type: 'string' }]))
    const opcoes = Array.from({ length: 50_000 }, (_, index) => `valor ${index} ${'longo '.repeat(6)}`)
    huge.tools = [{ name: 'misto', title: 'Misto', description: 'Grava atributos mistos do ERP.', inputSchema: { type: 'object', properties, additionalProperties: { type: 'string', enum: opcoes } }, annotations: { readOnlyHint: true } }]
    huge.toolsSyncedAt = new Date('2026-12-22')
    mocks.servers = [huge]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const schemaSize = JSON.stringify(turnToolSchema(mcp.tools[0]!)).length
    expect(schemaSize).toBeGreaterThan(2_400_000)
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const tool = turn.metaTools.find((item) => item.name === 'ferramentas_buscar')!
    const original = JSON.stringify
    let serialized = 0
    const spy = vi.spyOn(JSON, 'stringify').mockImplementation(((...args: Parameters<typeof JSON.stringify>) => {
      const out = original(...args)
      serialized += out?.length ?? 0
      return out
    }) as typeof JSON.stringify)
    try {
      const listed = (JSON.parse((await tool.run({ consulta: 'atributos mistos do ERP', dominio: 'mcp:erp' })).text) as Found).encontradas.find((hit) => hit.nome === 'mcp_erp_misto')!
      expect(listed).toMatchObject({ esquema: null, aviso: expect.stringContaining('grande demais para ser lido') })
      // Linear: poucas vezes o tamanho do esquema (a versão por propriedade serializava ~4.000 vezes o bloco grande).
      expect(serialized).toBeLessThan(schemaSize * 20)
    } finally {
      spy.mockRestore()
    }
  })

  it('F12: partes por propriedades continuam válidas e dentro do limite com a medição única', () => {
    const properties = Object.fromEntries(Array.from({ length: 400 }, (_, index) => [`campo_${index}`, { type: 'string', description: `Campo "${index}" ${'x'.repeat(150)}` }]))
    const schema = { type: 'object', properties, required: ['campo_0', 'campo_399'], additionalProperties: false }
    const parts = schemaParts(schema)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(JSON.stringify(part).length).toBeLessThanOrEqual(24_000 - 500)
    expect(Object.assign({}, ...parts.map((part) => part.properties))).toEqual(properties)
    expect(parts.flatMap((part) => (part.required as string[] | undefined) ?? [])).toEqual(['campo_0', 'campo_399'])
    expect(schemaParts(schema, undefined, 1).length).toBe(2)
  })

  it('F13: busca por termos e consulta por nome concordam quando a última propriedade passa do teto depois de 100 páginas provisórias', async () => {
    const huge = server(['vendedor'])
    const properties: Record<string, unknown> = Object.fromEntries(Array.from({ length: 110 }, (_, index) => [`c${index}`, { type: 'string', description: 'd'.repeat(1_000) }]))
    properties.ultima = { type: 'string', description: 'u'.repeat(30_000) }
    huge.tools = [{ name: 'tardio', title: 'Tardio', description: 'Grava cadastros tardios do ERP.', inputSchema: { type: 'object', description: 'c'.repeat(22_000), properties }, annotations: { readOnlyHint: true } }]
    huge.toolsSyncedAt = new Date('2026-12-23')
    mocks.servers = [huge]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const original = turnToolSchema(mcp.tools[0]!)
    // Sem a medição de todas as propriedades, a busca parava nas 101 páginas provisórias.
    expect(schemaParts(original, undefined, SCHEMA_MAX_PARTS).length).toBeLessThanOrEqual(SCHEMA_MAX_PARTS)
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const tool = turn.metaTools.find((item) => item.name === 'ferramentas_buscar')!
    const listed = (JSON.parse((await tool.run({ consulta: 'cadastros tardios do ERP', dominio: 'mcp:erp' })).text) as Found).encontradas.find((hit) => hit.nome === 'mcp_erp_tardio')!
    expect(listed).toMatchObject({ esquema: null, aviso: expect.stringContaining('por partes') })
    const first = JSON.parse((await tool.run({ nome: 'mcp_erp_tardio' })).text) as Found
    const total = first.encontradas[0]!.totalPartes as number
    expect(total).toBeGreaterThan(1)
    expect(total).toBeLessThanOrEqual(SCHEMA_MAX_PARTS)
    let text = ''
    for (let parte = 1; parte <= total; parte++) text += ((JSON.parse((await tool.run({ nome: 'mcp_erp_tardio', parte })).text) as Found).encontradas[0]!.esquema as { trecho: string }).trecho
    expect(JSON.parse(text)).toEqual(original)
  })

  it('F8: um resultado sozinho acima do orçamento da lista, mas dentro do teto real, vem inteiro', () => {
    const esquema = { type: 'object', properties: { texto: { type: 'string', description: 'x'.repeat(25_000) } } }
    const result = budgetedSearchResult([{ nome: 'grande', titulo: 'T', resumo: 'R', risco: 'read', esquema }, { nome: 'outra', titulo: 'T', resumo: 'R', risco: 'read', esquema: { type: 'object' } }])
    expect(result.encontradas[0]!.esquema).toEqual(esquema)
    expect(JSON.stringify(result).length).toBeLessThan(30_000)
    expect(result.aviso).toContain('ficaram de fora')
  })

  it('F3: vários esquemas médios entram inteiros até o orçamento; os que não cabem saem com aviso', () => {
    const esquema = { type: 'object', properties: { texto: { type: 'string', description: 'x'.repeat(7_000) } } }
    const hits = Array.from({ length: 6 }, (_, index) => ({ nome: `t${index}`, titulo: 'T', resumo: 'R', risco: 'read', esquema }))
    const result = budgetedSearchResult(hits)
    expect(result.encontradas.length).toBeGreaterThan(0)
    expect(result.encontradas.length).toBeLessThan(6)
    for (const hit of result.encontradas) expect(hit.esquema).toEqual(esquema)
    expect(result.aviso).toContain('ficaram de fora')
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(24_000)
  })

  it('executar pela proxy: o esquema vem da lista sincronizada e a conexão só abre na chamada', async () => {
    mocks.servers = [server(['vendedor'])]
    const mcp = await mcpToolsFor(['vendedor'], identity, { eager: false })
    const turn = createAssistantDynamicTurn({ tools: mcp.tools, servers: mcp.servers, settings: policy })
    const found = (await run(meta(turn, 'ferramentas_buscar'), { consulta: 'pedidos', dominio: 'mcp:erp' })) as Found
    expect(found.encontradas[0]).toMatchObject({ nome: 'mcp_erp_pedidos', esquema: { type: 'object' } })
    expect(mocks.connect).not.toHaveBeenCalled()
    expect(await meta(turn, 'ferramenta_executar').run({ nome: 'mcp_erp_pedidos', entrada: {} })).toMatchObject({ ok: true, text: 'ok' })
    expect(mocks.connect).toHaveBeenCalledTimes(1)
    expect(mocks.callTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'pedidos', arguments: {} }))
    await mcp.close()
  })
})
