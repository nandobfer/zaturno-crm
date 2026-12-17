import { describe, expect, it } from 'vitest'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { MCP_DOMAINS } from '@/features/mcp/constants'
import { isCompanyPath, type RouteToolDef } from '@/features/mcp/tools/define'
import { toolDescriptor } from '@/features/mcp/server/handler'
import { pathParamNames } from '@/features/mcp/server/route-invoker'
import { ALL_PERMISSION_KEYS } from '@/lib/permissions/catalog'
import { COMPANY_ROUTE_MARKER } from '@/lib/auth/company-route'
import { personCanUse, toolInputSchema } from '@/features/mcp/server/tool-executor'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'

const DOC_TOOLS = ['list_app_docs', 'read_app_doc', 'search_app_docs']
/** Envio real pelo WhatsApp (cliente ou público da campanha): irreversível, sempre destrutivo e com `confirmar: true`. */
const EXTERNAL_SEND_TOOLS = [
  'campanhas_aprovar',
  'campanhas_alteracao_aprovar',
  'campanhas_iniciar',
  'campanhas_retomar',
  'cotacoes_enviar',
  'cotacoes_reenviar',
  'propostas_enviar',
  'atendimento_responder',
  'atendimento_reagir',
  'atendimento_reenviar_mensagem',
  'atendimento_enviar_template',
  'atendimento_iniciar_conversa',
]
/** Ferramentas que nunca entram: criariam acesso que sobrevive ao token (conta com senha) ou ampliam privilégio. */
const NEVER_EXPOSED = [
  'usuarios_criar',
  'perfis_criar',
  'perfis_editar',
  // ZC-28: as escritas de configuração não incluem credencial de entrada nem política do próprio assistente.
  'configuracoes_fontes_dados_token_criar',
  'configuracoes_fontes_dados_tokens_criar',
  'usuarios_convidar',
  'perfis_conceder',
  'agente_assistente_ferramentas_salvar',
  'agente_assistente_confirmacoes_salvar',
]
/** Verbos que criam acesso (credencial, convite, papel ou permissão): nenhuma ferramenta pode ter um deles no nome. */
const ACCESS_GRANTING = /(^|_)(token|tokens|convidar|convite|conceder|credencial|senha|perfis?_(criar|editar)|usuarios_criar|permissoes?_(criar|editar|salvar))(_|$)/
const routeTools = MCP_TOOLS.filter((tool): tool is RouteToolDef => tool.kind === 'route')

/**
 * Rotas que nunca entram no MCP (segredos, tokens, lote, arquivos, privilégio): ver aicontext/modules/mcp.md. Exceções
 * estreitas: a integração Guias (ZC-24, `/integrations/guides/*`) e as versões da Landing Page (ZC-58,
 * `/integrations/landing/versions`), que não guardam segredo; e a GERAÇÃO do relatório em
 * PDF (ZC-30, `POST /[slug]/reports/pdf`) e em planilha (ZC-89, `POST /[slug]/reports/spreadsheet`), que devolvem JSON
 * com metadados — o download (`/reports/[id]/download`) e as demais rotas `/pdf` seguem fora.
 */
const FORBIDDEN_PATHS = [/^\/integrations(?!\/guides\/|\/landing\/versions$)/, /^\/ai\//, /^\/engramind/, /api-tokens/, /\/tokens/, /\/import(\/|$)/, /\/export$/, /price-imports/, /upload-url/, /\/bulk/, /assign-bulk/, /round-robin/, /\/transfer/, /(?<!^\/\[slug\]\/reports)\/pdf$/, /\/download$/, /^\/view-as/, /^\/learning/, /\/media/, /\/image$/, /\/logo$/, /\/cover$/, /batch-create/, /checkin|checkout/, /^\/users\/me/]

describe('registro das ferramentas do MCP', () => {
  it('nomes únicos, no padrão dominio_acao (exceto as de documentação)', () => {
    const names = MCP_TOOLS.map((tool) => tool.name)
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) if (!DOC_TOOLS.includes(name)) expect(name).toMatch(/^[a-z]+(_[a-z]+)+$/)
    expect(names).toEqual(expect.arrayContaining(DOC_TOOLS))
  })

  it('permissões existem no catálogo e domínios são conhecidos', () => {
    for (const tool of MCP_TOOLS) {
      for (const key of tool.permissoes) expect(ALL_PERMISSION_KEYS).toContain(key)
      expect(['geral', ...MCP_DOMAINS]).toContain(tool.dominio)
    }
    for (const domain of MCP_DOMAINS) expect(MCP_TOOLS.some((tool) => tool.dominio === domain)).toBe(true)
  })

  it('escrita nunca é marcada como leitura: GET é read; DELETE é write ou destructive; *_excluir é destructive', () => {
    for (const tool of routeTools) {
      if (tool.method === 'GET') expect(tool.risco, tool.name).toBe('read')
      if (tool.method === 'DELETE') expect(tool.risco, tool.name).not.toBe('read')
      if (tool.name.endsWith('_excluir') || tool.name.endsWith('_abortar') || tool.name.endsWith('_remover')) expect(tool.risco, tool.name).toBe('destructive')
    }
  })

  it('envio pelo WhatsApp e disparo de campanha são destrutivos e exigem confirmar: true', () => {
    for (const name of EXTERNAL_SEND_TOOLS) {
      const tool = MCP_TOOLS.find((item) => item.name === name)
      expect(tool, name).toBeDefined()
      expect(tool!.risco, name).toBe('destructive')
    }
    for (const tool of MCP_TOOLS.filter((item) => item.risco === 'destructive')) {
      const descriptor = toolDescriptor(tool)
      expect(descriptor.inputSchema.required as string[], tool.name).toContain('confirmar')
      expect(descriptor.annotations?.destructiveHint, tool.name).toBe(true)
    }
  })

  it('ZC-42: reset da conversa do contato — metadados fixos, confirmar: true obrigatório e só para quem tem conversations.reset', () => {
    const tool = MCP_TOOLS.find((item) => item.name === 'atendimento_conversa_resetar')
    expect(tool).toMatchObject({
      kind: 'route',
      dominio: 'atendimento',
      risco: 'destructive',
      permissoes: ['conversations.reset'],
      method: 'POST',
      path: '/[slug]/contacts/[contactId]/conversation/reset',
    })
    expect(Object.keys(tool!.input.shape)).toEqual(['contactId', 'numero', 'apagarMemorias'])
    const schema = toolInputSchema(tool!)
    expect(schema.safeParse({ contactId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }).success).toBe(false)
    expect(schema.safeParse({ contactId: 'aaaaaaaaaaaaaaaaaaaaaaaa', confirmar: true }).success).toBe(true)
    // Por número (v2): id do número, "sem" ou "todos", e a escolha das memórias.
    for (const numero of ['bbbbbbbbbbbbbbbbbbbbbbbb', 'sem', 'todos']) {
      expect(schema.safeParse({ contactId: 'aaaaaaaaaaaaaaaaaaaaaaaa', numero, apagarMemorias: false, confirmar: true }).success, numero).toBe(true)
    }
    expect(schema.safeParse({ contactId: 'aaaaaaaaaaaaaaaaaaaaaaaa', numero: 'Comercial', confirmar: true }).success).toBe(false)
    expect(schema.safeParse({ contactId: 'aaaaaaaaaaaaaaaaaaaaaaaa', apagarMemorias: 'sim', confirmar: true }).success).toBe(false)
    expect(personCanUse(tool!, buildAuthContext(makeUser(['admin'])))).toBe(true)
    for (const slug of ['diretoria', 'gerente', 'supervisor', 'vendedor']) expect(personCanUse(tool!, buildAuthContext(makeUser([slug]))), slug).toBe(false)
  })

  it('ZC-90: formas de alocação da campanha — leitura espelhando a rota (campaigns.view), sem entrada', () => {
    const tool = MCP_TOOLS.find((item) => item.name === 'campanhas_alocacao_opcoes')
    expect(tool).toMatchObject({ kind: 'route', dominio: 'campanhas', risco: 'read', permissoes: ['campaigns.view'], method: 'GET', path: '/[slug]/campaigns/allocation-options' })
    expect(Object.keys(tool!.input.shape)).toEqual([])
    expect(toolInputSchema(tool!).safeParse({}).success).toBe(true)
  })

  it('ZC-42 v2: opções do reset por número — leitura com metadados fixos, sem confirmação', () => {
    const tool = MCP_TOOLS.find((item) => item.name === 'atendimento_conversa_reset_opcoes')
    expect(tool).toMatchObject({
      kind: 'route',
      dominio: 'atendimento',
      risco: 'read',
      permissoes: ['conversations.reset'],
      method: 'GET',
      path: '/[slug]/contacts/[contactId]/conversation/reset',
    })
    expect(Object.keys(tool!.input.shape)).toEqual(['contactId'])
    expect(toolInputSchema(tool!).safeParse({ contactId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }).success).toBe(true)
    expect(personCanUse(tool!, buildAuthContext(makeUser(['admin'])))).toBe(true)
    for (const slug of ['diretoria', 'gerente', 'supervisor', 'vendedor']) expect(personCanUse(tool!, buildAuthContext(makeUser([slug]))), slug).toBe(false)
  })

  it('cadastro de usuário (senha de login) e edição de perfis ficam fora', () => {
    const names = MCP_TOOLS.map((tool) => tool.name)
    for (const name of NEVER_EXPOSED) expect(names).not.toContain(name)
    for (const tool of routeTools) if (tool.path === '/users') expect(tool.method, tool.name).toBe('GET')
  })

  it('ZC-28: nenhuma ferramenta de escrita cria acesso (token, convite, perfil, permissão) nem afrouxa a política do assistente', () => {
    for (const tool of MCP_TOOLS) if (tool.risco !== 'read') expect(ACCESS_GRANTING.test(tool.name), tool.name).toBe(false)
    const assistantWrite = MCP_TOOLS.find((tool) => tool.name === 'agente_assistente_config_salvar')!
    expect(Object.keys(assistantWrite.input.shape).sort()).toEqual(['displayName', 'fabColor'])
  })

  it('ZC-28: o domínio configuracoes tem leitura e escrita', () => {
    const config = MCP_TOOLS.filter((tool) => tool.dominio === 'configuracoes')
    expect(config.some((tool) => tool.risco === 'read')).toBe(true)
    expect(config.some((tool) => tool.risco === 'write')).toBe(true)
    expect(config.some((tool) => tool.risco === 'destructive')).toBe(true)
  })

  it('o domínio geral (sempre liberado) não tem ferramenta de dado de negócio', () => {
    const geral = MCP_TOOLS.filter((tool) => tool.dominio === 'geral')
    expect(geral.every((tool) => tool.kind === 'custom')).toBe(true)
    expect(geral.map((tool) => tool.name).sort()).toEqual(['conta_resumo', 'empresas_listar_minhas', 'list_app_docs', 'read_app_doc', 'search_app_docs'])
  })

  it('nenhuma rota proibida é espelhada', () => {
    // A exceção do relatório é só a geração: o download e os PDFs de proposta/cotação continuam proibidos.
    const pdf = FORBIDDEN_PATHS.find((pattern) => pattern.source.includes('pdf'))!
    expect(pdf.test('/[slug]/reports/[id]/pdf')).toBe(true)
    expect(pdf.test('/[slug]/proposals/[id]/pdf')).toBe(true)
    expect(pdf.test('/[slug]/reports/pdf')).toBe(false)
    // ZC-89: o download comum dos relatórios (PDF e planilhas) fica fora; a geração da planilha entra.
    const download = FORBIDDEN_PATHS.find((pattern) => pattern.source.includes('download'))!
    expect(download.test('/[slug]/reports/[id]/download')).toBe(true)
    for (const pattern of FORBIDDEN_PATHS) expect(pattern.test('/[slug]/reports/spreadsheet')).toBe(false)
    expect(routeTools.map((tool) => tool.path).filter((path) => path.startsWith('/[slug]/reports')).sort()).toEqual(['/[slug]/reports/pdf', '/[slug]/reports/spreadsheet'])
    for (const tool of routeTools) for (const pattern of FORBIDDEN_PATHS) expect(pattern.test(tool.path), `${tool.name} → ${tool.path}`).toBe(false)
  })

  it('ZC-24/ZC-58: as exceções de integrações são só Guias (/integrations/guides/*) e as versões da Landing Page; demais seguem fora', () => {
    const integrations = FORBIDDEN_PATHS[0]!
    for (const path of ['/integrations', '/integrations/ai', '/integrations/guides', '/integrations/guidesx/guias', '/integrations/landing', '/integrations/landing/versions/x']) expect(integrations.test(path), path).toBe(true)
    expect(integrations.test('/integrations/guides/guias')).toBe(false)
    expect(integrations.test('/integrations/landing/versions')).toBe(false)
    const guias = MCP_TOOLS.filter((tool) => tool.dominio === 'guias')
    expect(guias.map((tool) => tool.name).sort()).toEqual([
      'guias_alterar_status', 'guias_arquivar', 'guias_ativar_versao', 'guias_criar', 'guias_descartar_rascunho', 'guias_detalhar',
      'guias_editar_rascunho', 'guias_elementos_listar', 'guias_listar', 'guias_publicar', 'guias_rotas_listar', 'guias_versao_detalhar',
    ])
    for (const tool of guias) {
      expect(tool.kind === 'route' && tool.path.startsWith('/integrations/guides/'), tool.name).toBe(true)
      expect(tool.permissoes, tool.name).toEqual([tool.risco === 'read' ? 'integrations.guides.view' : 'integrations.guides.edit'])
    }
    expect(guias.find((tool) => tool.name === 'guias_arquivar')?.risco).toBe('destructive')
    // O realce na tela é só do assistente (decisão do dono): nenhuma ferramenta do MCP destaca elementos.
    expect(MCP_TOOLS.some((tool) => /destac/.test(tool.name))).toBe(false)
  })

  it('nenhuma ferramenta aceita companyId nem declara empresa/slug à mão', () => {
    for (const tool of MCP_TOOLS) {
      const keys = Object.keys(tool.input.shape)
      expect(keys, tool.name).not.toContain('companyId')
      // `slug` só é proibido como entrada nas ferramentas de empresa (no cadastro de empresa é o campo do formulário).
      if (tool.kind === 'route' && isCompanyPath(tool.path)) {
        expect(keys, tool.name).not.toContain('slug')
        expect(keys, tool.name).not.toContain('empresa')
      }
    }
  })

  it('ZC-45: custos do WhatsApp — nomes, riscos e permissões; preços são custom (sem espelhar /integrations/*)', () => {
    const expected: Array<[string, string, string, string]> = [
      ['whatsapp_precos_ler', 'custom', 'read', 'integrations.meta.view'],
      ['whatsapp_precos_salvar', 'custom', 'destructive', 'integrations.meta.edit'],
      ['configuracoes_whatsapp_custos', 'route', 'read', 'settings.whatsapp.costs.view'],
      ['configuracoes_whatsapp_custo_real', 'route', 'read', 'settings.whatsapp.costs.view'],
      ['configuracoes_whatsapp_limite_definir', 'route', 'destructive', 'settings.whatsapp.costs.edit'],
    ]
    for (const [name, kind, risco, permissao] of expected) {
      const tool = MCP_TOOLS.find((item) => item.name === name)
      expect(tool, name).toBeDefined()
      expect({ kind: tool!.kind, risco: tool!.risco, permissoes: tool!.permissoes, dominio: tool!.dominio }).toEqual({ kind, risco, permissoes: [permissao], dominio: 'configuracoes' })
    }
  })

  it('o JSON Schema de cada ferramenta é gerado e as de empresa expõem "empresa"', () => {
    for (const tool of MCP_TOOLS) {
      const descriptor = toolDescriptor(tool)
      expect(descriptor.inputSchema.type, tool.name).toBe('object')
      if (tool.kind === 'route' && isCompanyPath(tool.path)) expect(Object.keys(descriptor.inputSchema.properties as object)).toContain('empresa')
    }
  })

  it('cada rota existe, exporta o método e as de empresa passam por withCompanyRoute; parâmetros do caminho estão no input', async () => {
    for (const tool of routeTools) {
      const mod = await tool.load()
      const handler = mod[tool.method]
      expect(handler, `${tool.name}: ${tool.method} ${tool.path}`).toBeTypeOf('function')
      if (isCompanyPath(tool.path)) expect((handler as unknown as Record<symbol, unknown>)[COMPANY_ROUTE_MARKER], tool.name).toBe(true)
      if (!tool.request) for (const name of pathParamNames(tool.path).filter((param) => param !== 'slug')) expect(Object.keys(tool.input.shape), `${tool.name} sem ${name}`).toContain(name)
    }
  }, 180_000)
})
