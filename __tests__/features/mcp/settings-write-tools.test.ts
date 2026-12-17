import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { currentAuditOrigin, runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

/**
 * Ferramentas de escrita das configurações e dos agentes (ZC-28) pelo executor REAL do MCP e do assistente, até a rota
 * espelhada: metadados fixos, a mesma permissão da rota, 403 sem permissão, 404 da empresa e o caminho feliz chamando o
 * MESMO serviço da tela (com a origem da auditoria). Só os serviços são simulados.
 */

const mocks = vi.hoisted(() => ({
  auth: null as unknown,
  company: null as unknown,
  origins: [] as unknown[],
  saveAlertSettings: vi.fn(),
  saveSalesAgentSections: vi.fn(),
  toggleSalesAgent: vi.fn(),
  createAgentMemory: vi.fn(),
  listAgentMemories: vi.fn(),
  updateCompany: vi.fn(),
  getCompanyNumber: vi.fn(),
  loadAiFeature: vi.fn(),
  saveAiFeature: vi.fn(),
  updateGoalType: vi.fn(),
  updateAudiencePreset: vi.fn(),
  updateCustomField: vi.fn(),
  saveCompanyNumber: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: async () => undefined }))
vi.mock('@/lib/logger', async (importOriginal) => ({ ...(await importOriginal<object>()), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }), logApiError: vi.fn() }))
vi.mock('@/lib/auth/server', async (importOriginal) => {
  const { buildCompanyContext: build } = await import('@/lib/auth/context')
  const { AuthorizationError: AuthError } = await import('@/lib/auth/errors')
  return {
    ...(await importOriginal<object>()),
    getAuthContext: async () => mocks.auth,
    findActiveCompanyBySlug: async () => mocks.company,
    requireCompany: async () => {
      const ctx = mocks.company ? build(mocks.auth as never, mocks.company as never) : null
      if (!ctx) throw new AuthError(404)
      return ctx
    },
  }
})
vi.mock('@/features/alerts/services/alert-settings-service', async (importOriginal) => ({ ...(await importOriginal<object>()), saveAlertSettings: mocks.saveAlertSettings }))
vi.mock('@/features/sales-agent/services/settings-service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveSalesAgentSections: mocks.saveSalesAgentSections,
  toggleSalesAgent: mocks.toggleSalesAgent,
  assertCanConfigure: async () => undefined,
}))
vi.mock('@/features/ai/server/agent-memory-service', async (importOriginal) => ({ ...(await importOriginal<object>()), createAgentMemory: mocks.createAgentMemory, listAgentMemories: mocks.listAgentMemories }))
vi.mock('@/features/companies/services/company-service', async (importOriginal) => ({ ...(await importOriginal<object>()), updateCompany: mocks.updateCompany }))
vi.mock('@/features/whatsapp/numbers/number-service', async (importOriginal) => ({
  ...(await importOriginal<object>()), listCompanyNumbers: mocks.getCompanyNumber, createCompanyNumber: mocks.saveCompanyNumber,
  listNumberOptions: async () => [{ id: 'n1', titulo: 'Comercial', ativo: true }],
}))
vi.mock('@/features/goal-types/services/goal-type-service', async (importOriginal) => ({ ...(await importOriginal<object>()), updateGoalType: mocks.updateGoalType }))
vi.mock('@/features/audience-presets/services/audience-preset-service', async (importOriginal) => ({ ...(await importOriginal<object>()), updateAudiencePreset: mocks.updateAudiencePreset }))
vi.mock('@/features/custom-fields/services/custom-field-service', async (importOriginal) => ({ ...(await importOriginal<object>()), updateCustomField: mocks.updateCustomField }))
vi.mock('@/features/ai/server/settings', async (importOriginal) => ({ ...(await importOriginal<object>()), loadAiFeature: mocks.loadAiFeature, saveAiFeature: mocks.saveAiFeature }))

import { errorOutcome, executeTool } from '@/features/mcp/server/tool-executor'
import { invokeRouteTool } from '@/features/mcp/server/route-invoker'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { configuracoesEdicaoTools } from '@/features/mcp/tools/configuracoes-edicao'
import { agentesTools } from '@/features/mcp/tools/agentes'
import { maskSecrets, type McpToolDef } from '@/features/mcp/tools/define'
import { DEFAULT_ASSISTANT_FEATURE } from '@/features/ai/schemas'

/** Metadados fixos: muda um valor (risco, permissão, rota), o teste fica vermelho. */
const EXPECTED: Array<[name: string, risco: string, permissoes: string, rota: string]> = [
  ['configuracoes_whatsapp_numeros', 'read', 'settings.whatsapp.view', 'GET /[slug]/settings/whatsapp/numbers'],
  ['configuracoes_whatsapp_numero_cadastrar', 'destructive', 'settings.whatsapp.edit', 'POST /[slug]/settings/whatsapp/numbers'],
  ['configuracoes_whatsapp_numero_alterar', 'destructive', 'settings.whatsapp.edit', 'PUT /[slug]/settings/whatsapp/numbers/[numberId]'],
  ['configuracoes_whatsapp_numero_remover', 'destructive', 'settings.whatsapp.edit', 'DELETE /[slug]/settings/whatsapp/numbers/[numberId]'],
  ['configuracoes_whatsapp_numero_ativar', 'destructive', 'settings.whatsapp.select', 'PUT /[slug]/settings/whatsapp/numbers/[numberId]/active'],
  ['configuracoes_whatsapp_numero_conectar_meta', 'read', 'settings.whatsapp.edit', 'GET /[slug]/settings/whatsapp/numbers/embedded-signup'],
  ['configuracoes_whatsapp_numero_sincronizar_coexistencia', 'write', 'settings.whatsapp.edit', 'POST /[slug]/settings/whatsapp/numbers/[numberId]/coexistence-sync'],
  ['configuracoes_whatsapp_numero_atualizar', 'write', 'settings.whatsapp.view', 'POST /[slug]/settings/whatsapp/numbers/[numberId]/refresh'],
  ['configuracoes_whatsapp_confirmacao_leitura_salvar', 'write', 'settings.whatsapp.edit', 'PUT /[slug]/settings/whatsapp/numbers/[numberId]/read-receipt'],
  ['configuracoes_whatsapp_template_criar', 'write', 'settings.whatsapp.templates', 'POST /[slug]/settings/whatsapp/templates'],
  ['configuracoes_whatsapp_template_editar', 'write', 'settings.whatsapp.templates', 'PUT /[slug]/settings/whatsapp/templates/[templateId]'],
  ['configuracoes_whatsapp_template_excluir', 'destructive', 'settings.whatsapp.templates', 'DELETE /[slug]/settings/whatsapp/templates/[templateId]'],
  ['configuracoes_envio_documentos_salvar', 'write', 'settings.sales.preferences.edit', 'PUT /[slug]/settings/document-sending'],
  ['configuracoes_fontes_dados_trocar', 'write', 'settings.datasources.manage', 'PUT /[slug]/settings/data-sources/[entidade]'],
  ['configuracoes_campos_cliente_criar', 'write', 'settings.clientprofile.manage', 'POST /[slug]/settings/custom-fields'],
  ['configuracoes_campos_cliente_editar', 'write', 'settings.clientprofile.manage', 'PATCH /[slug]/settings/custom-fields/[id]'],
  ['configuracoes_campos_cliente_ordenar', 'write', 'settings.clientprofile.manage', 'PUT /[slug]/settings/custom-fields/reorder'],
  ['configuracoes_paineis_cliente_salvar', 'write', 'settings.clientprofile.manage', 'PUT /[slug]/settings/client-panels'],
  ['configuracoes_situacao_compra_salvar', 'write', 'settings.clientprofile.manage', 'PUT /[slug]/settings/purchase-status'],
  ['configuracoes_perfil_compra_salvar', 'write', 'settings.clientprofile.manage', 'PUT /[slug]/settings/purchase-profile'],
  ['configuracoes_campos_produto_criar', 'write', 'settings.products.manage', 'POST /[slug]/settings/products/custom-fields'],
  ['configuracoes_campos_produto_editar', 'write', 'settings.products.manage', 'PATCH /[slug]/settings/products/custom-fields/[id]'],
  ['configuracoes_campos_produto_ordenar', 'write', 'settings.products.manage', 'PUT /[slug]/settings/products/custom-fields/reorder'],
  ['configuracoes_condicoes_pagamento_criar', 'write', 'settings.products.manage', 'POST /[slug]/settings/payment-conditions'],
  ['configuracoes_condicoes_pagamento_editar', 'write', 'settings.products.manage', 'PATCH /[slug]/settings/payment-conditions/[id]'],
  ['configuracoes_condicoes_pagamento_ordenar', 'write', 'settings.products.manage', 'PUT /[slug]/settings/payment-conditions/reorder'],
  ['configuracoes_dashboards_salvar', 'write', 'settings.dashboards.edit', 'PUT /[slug]/settings/dashboards'],
  ['configuracoes_metas_criar', 'write', 'settings.goals.edit', 'POST /[slug]/settings/goal-types'],
  ['configuracoes_metas_editar', 'write', 'settings.goals.edit', 'PATCH /[slug]/settings/goal-types/[id]'],
  ['configuracoes_publicos_prontos', 'read', 'settings.audiences.edit', 'GET /[slug]/settings/audience-presets'],
  ['configuracoes_publicos_prontos_criar', 'write', 'settings.audiences.edit', 'POST /[slug]/settings/audience-presets'],
  ['configuracoes_publicos_prontos_editar', 'write', 'settings.audiences.edit', 'PATCH /[slug]/settings/audience-presets/[id]'],
  ['configuracoes_publicos_prontos_ordenar', 'write', 'settings.audiences.edit', 'PUT /[slug]/settings/audience-presets/reorder'],
  ['configuracoes_alertas_salvar', 'write', 'settings.alerts.edit', 'PUT /[slug]/settings/alerts'],
  ['configuracoes_carteira_devolucao_salvar', 'write', 'settings.portfolio.return', 'PUT /[slug]/settings/portfolio-return'],
  ['configuracoes_carteira_venda_teste', 'read', 'settings.portfolio.view', 'GET /[slug]/settings/portfolio-sale-trial'],
  ['configuracoes_carteira_venda_teste_salvar', 'write', 'settings.portfolio.return', 'PUT /[slug]/settings/portfolio-sale-trial'],
  ['configuracoes_carteira_importancia_salvar', 'write', 'settings.portfolio.importance', 'PUT /[slug]/settings/portfolio-importance'],
  ['configuracoes_resumo_matinal_templates', 'read', 'settings.portfolio.morning_summary', 'GET /[slug]/settings/morning-summary/templates'],
  ['configuracoes_resumo_matinal_salvar', 'write', 'settings.portfolio.morning_summary', 'PUT /[slug]/settings/morning-summary'],
  ['configuracoes_visitas_templates', 'read', 'settings.portfolio.visits', 'GET /[slug]/settings/visits/templates'],
  ['configuracoes_visitas_salvar', 'write', 'settings.portfolio.visits', 'PUT /[slug]/settings/visits'],
  ['configuracoes_tipos_compromisso_criar', 'write', 'settings.portfolio.edit', 'POST /[slug]/settings/appointment-types'],
  ['configuracoes_tipos_compromisso_editar', 'write', 'settings.portfolio.edit', 'PATCH /[slug]/settings/appointment-types/[id]'],
  ['configuracoes_vendas_preferencias_salvar', 'write', 'settings.sales.preferences.edit', 'PUT /[slug]/settings/sales-preferences'],
  ['configuracoes_modelo_proposta_criar', 'write', 'settings.sales.edit', 'POST /[slug]/settings/proposal-templates'],
  ['configuracoes_modelo_proposta_editar', 'write', 'settings.sales.edit', 'PUT /[slug]/settings/proposal-templates/[templateId]'],
  ['configuracoes_modelo_proposta_excluir', 'destructive', 'settings.sales.edit', 'DELETE /[slug]/settings/proposal-templates/[templateId]'],
  ['configuracoes_categoria_proposta_criar', 'write', 'settings.sales.edit', 'POST /[slug]/settings/proposal-categories'],
  ['configuracoes_categoria_proposta_editar', 'write', 'settings.sales.edit', 'PUT /[slug]/settings/proposal-categories/[categoryId]'],
  ['configuracoes_categoria_proposta_excluir', 'destructive', 'settings.sales.edit', 'DELETE /[slug]/settings/proposal-categories/[categoryId]'],
  ['configuracoes_empresa', 'read', 'company.data.view', 'GET /[slug]/company'],
  ['configuracoes_empresa_salvar', 'destructive', 'company.data.edit', 'PATCH /[slug]/company'],
  ['agente_vendedor_config_ler', 'read', 'sales_agent.configure', 'GET /[slug]/settings/sales-agent'],
  ['agente_vendedor_config_salvar', 'write', 'sales_agent.configure', 'PATCH /[slug]/settings/sales-agent'],
  ['agente_vendedor_situacao_alterar', 'destructive', 'sales_agent.configure', 'POST /[slug]/settings/sales-agent/toggle'],
  ['agente_vendedor_fichas_listar', 'read', 'sales_agent.configure', 'GET /[slug]/settings/sales-agent/cards'],
  ['agente_vendedor_ficha_salvar', 'write', 'sales_agent.configure', 'PUT /[slug]/settings/sales-agent/cards/[familia]'],
  ['agente_vendedor_ficha_excluir', 'destructive', 'sales_agent.configure', 'DELETE /[slug]/settings/sales-agent/cards/[familia]'],
  ['agente_vendedor_documentos_listar', 'read', 'sales_agent.configure', 'GET /[slug]/settings/sales-agent/knowledge'],
  ['agente_vendedor_documento_editar', 'write', 'sales_agent.configure', 'PATCH /[slug]/settings/sales-agent/knowledge/[id]'],
  ['agente_vendedor_documento_reprocessar', 'write', 'sales_agent.configure', 'POST /[slug]/settings/sales-agent/knowledge/[id]/retry'],
  ['agente_vendedor_documento_excluir', 'destructive', 'sales_agent.configure', 'DELETE /[slug]/settings/sales-agent/knowledge/[id]'],
  ['agente_vendedor_memorias_listar', 'read', 'sales_agent.configure', 'GET /[slug]/settings/sales-agent/memories'],
  ['agente_vendedor_memorias_criar', 'write', 'sales_agent.configure', 'POST /[slug]/settings/sales-agent/memories'],
  ['agente_vendedor_memorias_editar', 'write', 'sales_agent.configure', 'PATCH /[slug]/settings/sales-agent/memories/[id]'],
  ['agente_vendedor_memoria_excluir', 'destructive', 'sales_agent.configure', 'DELETE /[slug]/settings/sales-agent/memories/[id]'],
  ['agente_vendedor_memorias_globais_listar', 'read', 'integrations.ai.view', 'custom'],
  ['agente_vendedor_memorias_globais_criar', 'write', 'integrations.ai.edit', 'custom'],
  ['agente_vendedor_memorias_globais_editar', 'write', 'integrations.ai.edit', 'custom'],
  ['agente_vendedor_memoria_global_excluir', 'destructive', 'integrations.ai.edit', 'custom'],
  ['classificador_config_ler', 'read', 'classificador.configure', 'GET /[slug]/settings/classificador'],
  ['classificador_config_salvar', 'write', 'classificador.configure', 'PATCH /[slug]/settings/classificador'],
  ['classificador_situacao_alterar', 'destructive', 'classificador.configure', 'POST /[slug]/settings/classificador/toggle'],
  ['classificador_afinidades_listar', 'read', 'classificador.configure', 'GET /[slug]/settings/classificador/affinities'],
  ['classificador_afinidade_criar', 'write', 'classificador.configure', 'POST /[slug]/settings/classificador/affinities'],
  ['classificador_afinidade_editar', 'write', 'classificador.configure', 'PATCH /[slug]/settings/classificador/affinities/[id]'],
  ['classificador_afinidade_excluir', 'destructive', 'classificador.configure', 'DELETE /[slug]/settings/classificador/affinities/[id]'],
  ['agente_assistente_config_ler', 'read', 'integrations.ai.view', 'custom'],
  ['agente_assistente_config_salvar', 'write', 'integrations.ai.edit', 'custom'],
  ['ia_custos_por_agente', 'read', 'integrations.ai.view', 'custom'],
]

const NEW_TOOLS: McpToolDef[] = [...configuracoesEdicaoTools, ...agentesTools]
const tool = (name: string) => MCP_TOOLS.find((item) => item.name === name)!
const rotaOf = (item: McpToolDef) => (item.kind === 'route' ? `${item.method} ${item.path}` : 'custom')

const roleWith = (permissoes: string[], extra: Record<string, unknown> = {}) => makeRoleRow('teste', { permissoes, escopos: [], ...extra })
const owner = () => buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [roleWith(['*'])] }))
const nobody = () => buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [roleWith([])] }))
const linkedOnly = (permissoes: string[]) => buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('restrito', { permissoes, escopos: ['empresa'] })] }))
const mcp = { authId: 'auth-1', userId: IDS.user, tokenId: 't1', prefixo: 'zt_abc' }
const assistant = { canal: 'assistente' as const, authId: 'auth-1', userId: IDS.user, sessaoId: 's1' }

async function call(name: string, args: Record<string, unknown>, principal: Parameters<typeof runWithTokenPrincipal>[0] = mcp) {
  const auth = mocks.auth as ReturnType<typeof owner>
  const outcome = await runWithTokenPrincipal({ ...principal!, ferramenta: name }, async () => {
    try {
      return await executeTool(tool(name), args, auth, { defaultCompanySlug: 'acme' })
    } catch (error) {
      return errorOutcome(error)
    }
  })
  const text = (outcome.result.content[0] as { text: string }).text
  return { ...outcome, text, data: outcome.ok ? JSON.parse(text) : null }
}

/** Permissão declarada na rota para o método (`permission` ou `anyPermission`). */
function routePermissions(item: Extract<McpToolDef, { kind: 'route' }>): string[] {
  const file = join(process.cwd(), 'src/app/api', item.path.replace(/^\//, ''), 'route.ts')
  const source = readFileSync(file, 'utf8')
  const block = source.split(/export const /).find((part) => part.startsWith(`${item.method} `))
  expect(block, `${item.name}: ${item.method} em ${file}`).toBeDefined()
  const single = block!.match(/permission:\s*"([^"]+)"/)
  if (single) return [single[1]!]
  const many = block!.match(/anyPermission:\s*\[([^\]]+)\]/)
  return many ? [...many[1]!.matchAll(/"([^"]+)"/g)].map((match) => match[1]!) : []
}

beforeEach(() => {
  mocks.auth = owner()
  mocks.company = makeCompany()
  for (const fn of [mocks.saveAlertSettings, mocks.saveSalesAgentSections, mocks.toggleSalesAgent, mocks.createAgentMemory, mocks.listAgentMemories, mocks.updateCompany, mocks.getCompanyNumber, mocks.loadAiFeature, mocks.saveAiFeature, mocks.updateGoalType, mocks.updateAudiencePreset, mocks.updateCustomField, mocks.saveCompanyNumber]) fn.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('ZC-28: catálogo das ferramentas de configuração', () => {
  it('assistente lista opções de envio com acesso ao Atendimento, sem permissão de configuração', async () => {
    mocks.auth = linkedOnly(['conversations.view', 'conversations.send_template'])
    const allowed = await call('whatsapp_numeros_envio_listar', {}, assistant)
    expect(allowed.ok, allowed.text).toBe(true)
    expect(allowed.data).toEqual({ numbers: [{ id: 'n1', titulo: 'Comercial', ativo: true }] })
    expect((await call('configuracoes_whatsapp_numeros', {}, assistant)).ok).toBe(false)
    mocks.auth = linkedOnly([])
    expect((await call('whatsapp_numeros_envio_listar', {}, assistant)).ok).toBe(false)
  })
  it('metadados fixos de cada ferramenta nova (nome, risco, permissões, rota) e todas no domínio configuracoes', () => {
    expect(NEW_TOOLS.map((item) => [item.name, item.risco, item.permissoes.join(','), rotaOf(item)])).toEqual(EXPECTED)
    for (const item of NEW_TOOLS) expect(item.dominio, item.name).toBe('configuracoes')
  })

  it('cada ferramenta de rota declara a MESMA permissão que a rota espelhada exige', () => {
    for (const item of NEW_TOOLS) {
      if (item.kind !== 'route') continue
      const declared = routePermissions(item)
      expect(declared.length, item.name).toBeGreaterThan(0)
      expect(item.permissoes.every((key) => declared.includes(key)), `${item.name}: ${item.permissoes} × ${declared}`).toBe(true)
    }
  })

  it('fonte única: todas aparecem no catálogo do assistente sem mudança nele', async () => {
    const { assistantToolMetas, assertKnownAssistantTools } = await import('@/features/assistant/server/tool-catalog')
    const names = assistantToolMetas().map((item) => item.name)
    for (const item of NEW_TOOLS) expect(names, item.name).toContain(item.name)
    for (const name of ['agente_vendedor_situacao_alterar', 'configuracoes_whatsapp_numero_cadastrar', 'configuracoes_whatsapp_numero_ativar', 'configuracoes_empresa_salvar'])
      expect(() => assertKnownAssistantTools({ disabledTools: [], confirmationOverrides: { [name]: false } })).toThrow(expect.objectContaining({ code: 'ASSISTANT_CONFIRMATION_LOCKED' }))
  })

  it('nenhum texto novo fixa o nome do assistente', () => {
    for (const file of ['configuracoes-edicao.ts', 'agentes.ts']) expect(readFileSync(join(process.cwd(), 'src/features/mcp/tools', file), 'utf8').toLowerCase()).not.toContain('titania')
  })
})

describe('ZC-28: autorização pela rota espelhada', () => {
  it('sem permissão, toda escrita de rota responde 403 e não chama o serviço', async () => {
    mocks.auth = nobody()
    for (const item of NEW_TOOLS) {
      if (item.kind !== 'route' || item.risco === 'read') continue
      const params = Object.fromEntries(Object.keys(item.input.shape).filter((key) => /^(id|templateId|categoryId|familia|entidade|numeroId)$/.test(key)).map((key) => [key, key === 'templateId' && item.path.includes('whatsapp') ? '123' : key === 'entidade' ? 'clientes' : key === 'familia' ? 'sementes' : IDS.branch1]))
      // Direto na rota espelhada (sem o schema da ferramenta): a rota recusa pela permissão antes de ler o corpo.
      const outcome = await runWithTokenPrincipal({ ...mcp, ferramenta: item.name }, () => invokeRouteTool(item, params, { slug: 'acme' }))
      expect(outcome.status, item.name).toBe(403)
    }
    expect(mocks.saveAlertSettings).not.toHaveBeenCalled()
    expect(mocks.saveSalesAgentSections).not.toHaveBeenCalled()
    expect(mocks.toggleSalesAgent).not.toHaveBeenCalled()
    expect(mocks.updateCompany).not.toHaveBeenCalled()
  }, 120_000)

  it('empresa inexistente ou sem acesso: 404 genérica', async () => {
    mocks.company = null
    for (const name of ['agente_vendedor_config_ler', 'agente_vendedor_config_salvar']) expect(await call(name, {}), name).toMatchObject({ ok: false, status: 404 })
    expect(mocks.saveSalesAgentSections).not.toHaveBeenCalled()
  })
})

describe('ZC-28: caminho feliz pelo mesmo serviço da tela', () => {
  it('alertas: chama saveAlertSettings e a auditoria leva a origem mcp', async () => {
    mocks.saveAlertSettings.mockImplementation(async () => {
      mocks.origins.push(currentAuditOrigin())
      return { ok: true }
    })
    const { ACTIVE_ALERT_TYPES, ALERT_TYPE_DEFS } = await import('@/features/alerts/constants')
    // O custo do WhatsApp (ZC-45) tem configuração própria e é opcional no corpo (ausente = mantém o gravado).
    const tipos = Object.fromEntries(ACTIVE_ALERT_TYPES.filter((tipo) => tipo !== 'custo_whatsapp').map((tipo) => [tipo, { ligado: true, prazo: ALERT_TYPE_DEFS[tipo].min ?? 1 }]))
    const outcome = await call('configuracoes_alertas_salvar', { tipos })
    expect(outcome.ok, outcome.text).toBe(true)
    expect(mocks.saveAlertSettings).toHaveBeenCalledTimes(1)
    expect(mocks.origins.at(-1)).toMatchObject({ canal: 'mcp', ferramenta: 'configuracoes_alertas_salvar' })
  })

  it('Agente Vendedor: o mesmo resultado do PATCH /settings/sales-agent (mesmo serviço, mesma entrada), só a seção enviada', async () => {
    const dto = { geral: { nome: 'Lia' }, ativo: false }
    mocks.saveSalesAgentSections.mockImplementation(async () => {
      mocks.origins.push(currentAuditOrigin())
      return dto
    })
    const section = { assuntos: { proibidos: [] } }
    const outcome = await call('agente_vendedor_config_salvar', section, assistant)
    expect(outcome.ok, outcome.text).toBe(true)
    expect(outcome.data).toEqual(dto)
    const [ctx, body] = mocks.saveSalesAgentSections.mock.calls[0]!
    expect((ctx as { companyId: string }).companyId).toBe(IDS.companyA)
    expect(Object.keys(body as object)).toEqual(['assuntos'])
    expect(mocks.origins.at(-1)).toMatchObject({ canal: 'assistente', sessaoId: 's1' })
  })

  it('Agente Vendedor: nome curto com o agente ligado volta o 422 do serviço (AGENT_NAME_REQUIRED)', async () => {
    mocks.saveSalesAgentSections.mockRejectedValue(new DomainError(422, 'Dê um nome ao agente', 'AGENT_NAME_REQUIRED'))
    const outcome = await call('agente_vendedor_config_salvar', {})
    expect(outcome).toMatchObject({ ok: false, status: 422, code: 'AGENT_NAME_REQUIRED' })
  })

  it('ligar/desligar o Agente Vendedor: destrutiva (exige confirmar) e NÃO presume a confirmação das conversas', async () => {
    expect((await call('agente_vendedor_situacao_alterar', { ativo: false })).ok).toBe(false)
    expect(mocks.toggleSalesAgent).not.toHaveBeenCalled()
    // O serviço real recusa sem `confirmar` quando há conversas com o agente.
    mocks.toggleSalesAgent.mockImplementation(async (_ctx: unknown, input: { confirmar?: boolean }) => {
      if (!input.confirmar) throw new DomainError(409, '3 conversas estão com o agente agora.', 'AGENT_HAS_CONVERSATIONS', { conversas: 3 })
      return { ativo: false }
    })
    const blocked = await call('agente_vendedor_situacao_alterar', { ativo: false, confirmar: true })
    expect(blocked).toMatchObject({ ok: false, status: 409, code: 'AGENT_HAS_CONVERSATIONS' })
    expect(blocked.text).toContain('"conversas": 3')
    expect(mocks.toggleSalesAgent.mock.calls[0]![1]).toEqual({ ativo: false })
    const done = await call('agente_vendedor_situacao_alterar', { ativo: false, confirmarConversas: true, confirmar: true })
    expect(done.ok, done.text).toBe(true)
    expect(mocks.toggleSalesAgent.mock.calls[1]![1]).toEqual({ ativo: false, confirmar: true })
  })

  it('ZC-37: cadastrar número é destrutiva (exige confirmar) e chega ao serviço da tela com o rótulo', async () => {
    mocks.saveCompanyNumber.mockResolvedValue({ id: IDS.branch1, phoneNumberId: '2' })
    const base = { wabaId: '1', phoneNumberId: '2', appId: '3', accessToken: 'EAAG', appSecret: 's', rotulo: 'Comercial' }
    expect((await call('configuracoes_whatsapp_numero_cadastrar', base)).ok).toBe(false)
    expect(mocks.saveCompanyNumber).not.toHaveBeenCalled()
    const done = await call('configuracoes_whatsapp_numero_cadastrar', { ...base, confirmar: true })
    expect(done.ok, done.text).toBe(true)
    expect(mocks.saveCompanyNumber.mock.calls[0]![1]).toMatchObject({ phoneNumberId: '2', rotulo: 'Comercial' })
  })

  it('edição parcial não aplica defaults: só o nome chega ao serviço (meta, público pronto e campo personalizado)', async () => {
    mocks.updateGoalType.mockResolvedValue({ id: IDS.branch1 })
    mocks.updateAudiencePreset.mockResolvedValue({ id: IDS.branch1 })
    mocks.updateCustomField.mockResolvedValue({ id: IDS.branch1 })
    expect((await call('configuracoes_metas_editar', { id: IDS.branch1, nome: 'Novo nome' })).ok).toBe(true)
    expect(mocks.updateGoalType.mock.calls[0]!.find((arg) => arg && typeof arg === 'object' && 'nome' in arg)).toEqual({ nome: 'Novo nome' })
    expect((await call('configuracoes_publicos_prontos_editar', { id: IDS.branch1, nome: 'Clientes VIP' })).ok).toBe(true)
    expect(mocks.updateAudiencePreset.mock.calls[0]!.find((arg) => arg && typeof arg === 'object' && 'nome' in arg)).toEqual({ nome: 'Clientes VIP' })
    const field = await call('configuracoes_campos_cliente_editar', { id: IDS.branch1, usos: { lista: true } })
    expect(field.ok, field.text).toBe(true)
    expect(mocks.updateCustomField.mock.calls[0]!.find((arg) => arg && typeof arg === 'object' && 'usos' in arg)).toEqual({ usos: { lista: true } })
    // O schema da ferramenta (que o modelo vê) também não preenche nada.
    expect(tool('configuracoes_campos_cliente_editar').input.parse({ id: IDS.branch1, apresentacao: { destaque: true } })).toEqual({ id: IDS.branch1, apresentacao: { destaque: true } })
  })

  it('memória da empresa: com 50 ativas o serviço recusa com 409 MEMORY_LIMIT e a ferramenta devolve o erro claro', async () => {
    mocks.createAgentMemory.mockRejectedValue(new DomainError(409, 'Limite de 50 memórias ativas. Exclua uma antes.', 'MEMORY_LIMIT'))
    const outcome = await call('agente_vendedor_memorias_criar', { texto: 'Atender sempre com cordialidade' })
    expect(outcome).toMatchObject({ ok: false, status: 409, code: 'MEMORY_LIMIT' })
    expect(outcome.text).toContain('Limite de 50')
  })

  it('cadastro da empresa: o identificador novo vira o slug do corpo; a empresa é a da URL', async () => {
    mocks.updateCompany.mockResolvedValue({ id: IDS.companyA, slug: 'acme-nova' })
    const outcome = await call('configuracoes_empresa_salvar', { identificador: 'acme-nova', confirmar: true })
    expect(outcome.ok, outcome.text).toBe(true)
    const args = mocks.updateCompany.mock.calls[0]!
    expect(args).toContainEqual(expect.objectContaining({ slug: 'acme-nova' }))
  })
})

describe('ZC-28: memórias globais do Agente Vendedor', () => {
  it('perfil com restrição de empresa: FORBIDDEN mesmo com integrations.ai.edit', async () => {
    mocks.auth = linkedOnly(['integrations.ai.view', 'integrations.ai.edit'])
    const outcome = await call('agente_vendedor_memorias_globais_criar', { texto: 'Vale para todas as empresas' })
    expect(outcome).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' })
    expect(mocks.createAgentMemory).not.toHaveBeenCalled()
  })

  it('perfil sem restrição e com a permissão: grava no escopo global', async () => {
    mocks.createAgentMemory.mockResolvedValue({ id: 'm1' })
    const outcome = await call('agente_vendedor_memorias_globais_criar', { texto: 'Vale para todas as empresas' })
    expect(outcome.ok, outcome.text).toBe(true)
    expect(mocks.createAgentMemory.mock.calls[0]![0]).toEqual({ escopo: 'global', companyId: null })
  })

  it('perfil sem restrição mas sem a permissão de IA: FORBIDDEN', async () => {
    mocks.auth = buildAuthContext(makeUser([], [], { cargos: [roleWith(['sales_agent.configure'])] }))
    const outcome = await call('agente_vendedor_memorias_globais_listar', {})
    expect(outcome).toMatchObject({ ok: false, code: 'FORBIDDEN' })
  })
})

describe('ZC-28: Agente Assistente (só nome e cor)', () => {
  beforeEach(() => {
    mocks.loadAiFeature.mockResolvedValue({ settings: { ...DEFAULT_ASSISTANT_FEATURE, provider: 'openai', model: 'gpt-x', instructions: 'segredo da casa' }, isDefault: false, updatedAt: null })
    mocks.saveAiFeature.mockImplementation(async (_feature: string, settings: unknown) => ({ settings }))
  })

  it('salvar o nome grava pelo saveAiFeature mantendo o resto da configuração', async () => {
    const outcome = await call('agente_assistente_config_salvar', { displayName: 'Agente Oberon' })
    expect(outcome.ok, outcome.text).toBe(true)
    expect(outcome.data).toEqual({ displayName: 'Agente Oberon', fabColor: DEFAULT_ASSISTANT_FEATURE.fabColor })
    const [feature, settings] = mocks.saveAiFeature.mock.calls[0]!
    expect(feature).toBe('assistant')
    expect(settings).toMatchObject({ displayName: 'Agente Oberon', provider: 'openai', model: 'gpt-x' })
  })

  it('política, provedor e instruções não entram pela ferramenta (entrada estrita)', async () => {
    for (const extra of [{ disabledTools: [] }, { confirmationOverrides: {} }, { provider: 'openai' }, { toolLoading: 'full' }]) {
      const outcome = await call('agente_assistente_config_salvar', { displayName: 'X', ...extra })
      expect(outcome).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    }
    expect(mocks.saveAiFeature).not.toHaveBeenCalled()
  })

  it('a leitura não devolve provedor, modelo nem instruções', async () => {
    const outcome = await call('agente_assistente_config_ler', {})
    expect(outcome.ok).toBe(true)
    expect(Object.keys(outcome.data).sort()).toEqual(['confirmationOverrides', 'disabledTools', 'displayName', 'entregaFerramentas', 'fabColor', 'ligado'])
    // ZC-88: a entrega das ferramentas é só consulta pela conversa.
    expect(outcome.data.entregaFerramentas).toBe('dynamic')
    expect(outcome.text).not.toContain('gpt-x')
    expect(outcome.text).not.toContain('segredo da casa')
  })

  it('sem integrations.ai.edit: FORBIDDEN', async () => {
    mocks.auth = buildAuthContext(makeUser([], [], { cargos: [roleWith(['integrations.ai.view'])] }))
    expect(await call('agente_assistente_config_salvar', { fabColor: 'primary' })).toMatchObject({ ok: false, code: 'FORBIDDEN' })
  })
})

describe('ZC-28: segredos do WhatsApp', () => {
  it('a leitura do número só informa se o segredo está definido', async () => {
    mocks.getCompanyNumber.mockResolvedValue([{ id: 'n1', phoneNumberId: '123', ativo: true, accessTokenConfigurado: true, appSecretConfigurado: true }])
    const outcome = await call('configuracoes_whatsapp_numeros', {})
    expect(outcome.ok, outcome.text).toBe(true)
    expect(outcome.data.numbers[0]).toMatchObject({ accessTokenConfigurado: true, appSecretConfigurado: true })
    expect(Object.keys(outcome.data.numbers[0])).not.toContain('accessToken')
  })

  it('maskSecrets troca o valor do segredo por "definido" e mantém o vazio', () => {
    const salvar = tool('configuracoes_whatsapp_numero_cadastrar')
    expect(salvar.segredos).toEqual(['accessToken', 'appSecret', 'twoStepPin'])
    expect(tool('configuracoes_whatsapp_numero_alterar').segredos).toEqual(['accessToken', 'appSecret', 'twoStepPin'])
    const masked = maskSecrets(salvar, { wabaId: '1', accessToken: 'EAAG-segredo', appSecret: '', twoStepPin: '123456' })
    expect(masked).toEqual({ wabaId: '1', accessToken: 'definido', appSecret: '', twoStepPin: 'definido' })
    expect(maskSecrets(tool('configuracoes_alertas_salvar'), { a: 1 })).toEqual({ a: 1 })
  })
})

void AuthorizationError
void buildCompanyContext
