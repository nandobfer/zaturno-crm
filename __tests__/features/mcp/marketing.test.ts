import { describe, expect, it } from 'vitest'
import { marketingTools } from '@/features/mcp/tools/marketing'
import { MCP_TOOLS } from '@/features/mcp/tools'
import type { RouteToolDef } from '@/features/mcp/tools/define'
import { personCanUse } from '@/features/mcp/server/tool-executor'
import { toolDescriptor } from '@/features/mcp/server/handler'

/** ZC-93: as ferramentas de Marketing espelham as rotas reais; as que mudam autorização ou apagam dado são destrutivas. */

const CONTACT = '/[slug]/contacts/[contactId]/marketing'
const LEAD_ADS = '/[slug]/marketing/meta-lead-ads'
const EVENTS = '/[slug]/marketing/events'
const CONVERSIONS = '/[slug]/leads/[id]/marketing/conversions'
const STAGES = '/[slug]/marketing/meta-conversion-leads/connections'
const META = '/[slug]/marketing/meta-whatsapp/connections'
const META_ADS = '/[slug]/marketing/meta-ads/connections'
const SITES = '/[slug]/marketing/sites'
const GOOGLE = '/[slug]/marketing/google-ads'
const EXPECTED = [
  ['marketing_painel_consultar', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/dashboard'],
  ['marketing_origens_comparar', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/dashboard'],
  ['marketing_campanhas_com_vendas', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/dashboard'],
  ['marketing_leads_listar', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/dashboard/leads'],
  ['marketing_leads_sem_atendimento', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/dashboard/leads'],
  ['marketing_envios_diagnosticar', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/diagnostics'],
  ['marketing_reconciliacoes_listar', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/reconciliations'],
  ['marketing_reconciliacao_ler', 'read', 'marketing.view,funnel.view', 'GET /[slug]/marketing/reconciliations/[id]'],
  ['marketing_conversion_leads_listar', 'read', 'marketing.view,marketing.configure,marketing.manage_sends', `GET ${STAGES}`],
  ['marketing_conversion_leads_ler', 'read', 'marketing.view,marketing.configure,marketing.manage_sends', `GET ${STAGES}/[connectionId]`],
  ['marketing_conversion_leads_opcoes', 'read', 'marketing.view,marketing.configure', `GET ${STAGES}/options`],
  ['marketing_conversion_leads_configurar', 'destructive', 'marketing.configure', `PATCH ${STAGES}/[connectionId]`],
  ['marketing_conversion_leads_diagnostico', 'read', 'marketing.view', `GET ${STAGES}/[connectionId]/diagnostics`],
  ['marketing_conversion_leads_verificar', 'destructive', 'marketing.configure', `POST ${STAGES}/[connectionId]/verify`],
  ['marketing_conversion_leads_simular', 'read', 'marketing.view', `POST ${CONVERSIONS}/[conversionId]/meta-conversion-leads/simulate`],
  ['marketing_conversion_leads_testar', 'destructive', 'marketing.manage_sends', `POST ${STAGES}/[connectionId]/test`],
  ['marketing_conversion_leads_ativar', 'destructive', 'marketing.manage_sends', `POST ${STAGES}/[connectionId]/activate`],
  ['marketing_conversion_leads_pausar', 'destructive', 'marketing.manage_sends', `POST ${STAGES}/[connectionId]/pause`],
  ['marketing_conversion_leads_reprocessar', 'destructive', 'marketing.manage_sends', `POST ${CONVERSIONS}/[conversionId]/meta/[deliveryId]/reprocess`],
  ['marketing_meta_paginas_listar', 'read', 'marketing.view,marketing.configure', `GET ${LEAD_ADS}`],
  ['marketing_meta_pagina_verificar', 'write', 'marketing.configure', `POST ${LEAD_ADS}/pages/[id]/verify`],
  ['marketing_meta_pagina_sincronizar', 'write', 'marketing.configure', `POST ${LEAD_ADS}/pages/[id]/sync`],
  ['marketing_meta_pagina_desconectar', 'destructive', 'marketing.configure', `DELETE ${LEAD_ADS}/pages/[id]`],
  ['marketing_meta_formularios_listar', 'read', 'marketing.view,marketing.configure', `GET ${LEAD_ADS}/forms`],
  ['marketing_meta_formulario_ler', 'read', 'marketing.view,marketing.configure', `GET ${LEAD_ADS}/forms/[id]`],
  ['marketing_meta_formulario_configurar', 'destructive', 'marketing.configure', `PUT ${LEAD_ADS}/forms/[id]`],
  ['marketing_meta_formulario_ativar', 'destructive', 'marketing.configure', `PUT ${LEAD_ADS}/forms/[id]/active`],
  ['marketing_meta_formulario_simular', 'read', 'marketing.configure', `POST ${LEAD_ADS}/forms/[id]/simulate`],
  ['marketing_meta_recebimentos_listar', 'read', 'marketing.view', `GET ${LEAD_ADS}/receipts`],
  ['marketing_meta_recebimento_recuperar', 'write', 'marketing.configure', `POST ${LEAD_ADS}/receipts/[id]/retry`],
  ['marketing_formularios_listar', 'read', 'marketing.view', 'GET /[slug]/marketing/forms'],
  ['marketing_eventos_listar', 'read', 'marketing.view,marketing.configure', `GET ${EVENTS}`],
  ['marketing_eventos_opcoes', 'read', 'marketing.view,marketing.configure', `GET ${EVENTS}/options`],
  ['marketing_evento_ler', 'read', 'marketing.view,marketing.configure', `GET ${EVENTS}/[eventId]`],
  ['marketing_evento_versoes', 'read', 'marketing.view,marketing.configure', `GET ${EVENTS}/[eventId]/versions`],
  ['marketing_evento_criar', 'destructive', 'marketing.configure', `POST ${EVENTS}`],
  ['marketing_evento_alterar', 'destructive', 'marketing.configure', `PATCH ${EVENTS}/[eventId]`],
  ['marketing_conversoes_listar', 'read', 'marketing.view', `GET ${CONVERSIONS}`],
  ['marketing_conversao_ler', 'read', 'marketing.view', `GET ${CONVERSIONS}/[conversionId]`],
  ['marketing_conversao_simular', 'read', 'marketing.view', `POST ${CONVERSIONS}/simulate`],
  ['marketing_meta_whatsapp_listar', 'read', 'marketing.view,marketing.configure', `GET ${META}`],
  ['marketing_meta_whatsapp_ler', 'read', 'marketing.view,marketing.configure', `GET ${META}/[connectionId]`],
  ['marketing_meta_whatsapp_opcoes', 'read', 'marketing.view,marketing.configure', `GET ${META}/options`],
  ['marketing_meta_whatsapp_configurar', 'destructive', 'marketing.configure', `PUT ${META}/[connectionId]`],
  ['marketing_meta_whatsapp_diagnostico', 'read', 'marketing.view', `GET ${META}/[connectionId]/diagnostics`],
  ['marketing_meta_whatsapp_verificar', 'destructive', 'marketing.configure', `POST ${META}/[connectionId]/verify`],
  ['marketing_meta_whatsapp_simular', 'read', 'marketing.view', `POST ${CONVERSIONS}/[conversionId]/meta/simulate`],
  ['marketing_meta_whatsapp_testar', 'destructive', 'marketing.manage_sends', `POST ${META}/[connectionId]/test`],
  ['marketing_meta_whatsapp_ativar', 'destructive', 'marketing.manage_sends', `POST ${META}/[connectionId]/activate`],
  ['marketing_meta_whatsapp_pausar', 'destructive', 'marketing.manage_sends', `POST ${META}/[connectionId]/pause`],
  ['marketing_meta_whatsapp_reprocessar', 'destructive', 'marketing.manage_sends', `POST ${CONVERSIONS}/[conversionId]/meta/[deliveryId]/reprocess`],
  ['marketing_meta_web_listar', 'read', 'marketing.view,marketing.configure', `GET ${META_ADS}`],
  ['marketing_meta_web_ler', 'read', 'marketing.view,marketing.configure', `GET ${META_ADS}/[connectionId]`],
  ['marketing_meta_web_opcoes', 'read', 'marketing.view,marketing.configure', `GET ${META_ADS}/options`],
  ['marketing_meta_web_configurar', 'destructive', 'marketing.configure', `PATCH ${META_ADS}/[connectionId]`],
  ['marketing_meta_web_verificar', 'destructive', 'marketing.configure', `POST ${META_ADS}/[connectionId]/verify`],
  ['marketing_meta_web_diagnostico', 'read', 'marketing.view', `GET ${META_ADS}/[connectionId]/diagnostics`],
  ['marketing_meta_web_simular', 'read', 'marketing.view', `POST ${CONVERSIONS}/[conversionId]/meta-ads/simulate`],
  ['marketing_meta_web_testar', 'destructive', 'marketing.manage_sends', `POST ${META_ADS}/[connectionId]/test`],
  ['marketing_meta_web_ativar', 'destructive', 'marketing.manage_sends', `POST ${META_ADS}/[connectionId]/activate`],
  ['marketing_meta_web_pausar', 'destructive', 'marketing.manage_sends', `POST ${META_ADS}/[connectionId]/pause`],
  ['marketing_meta_web_reprocessar', 'destructive', 'marketing.manage_sends', `POST ${CONVERSIONS}/[conversionId]/meta/[deliveryId]/reprocess`],
  ['marketing_sites_listar', 'read', 'marketing.view,marketing.configure', `GET ${SITES}`],
  ['marketing_site_diagnostico', 'read', 'marketing.view,marketing.configure', `GET ${SITES}/[siteId]`],
  ['marketing_site_opcoes', 'read', 'marketing.view,marketing.configure', `GET ${SITES}/options`],
  ['marketing_site_criar', 'destructive', 'marketing.configure', `POST ${SITES}`],
  ['marketing_site_configurar', 'destructive', 'marketing.configure', `PATCH ${SITES}/[siteId]`],
  ['marketing_site_ativar', 'destructive', 'marketing.configure', `PATCH ${SITES}/[siteId]`],
  ['marketing_formulario_criar', 'destructive', 'marketing.configure', `POST ${SITES}/[siteId]/forms`],
  ['marketing_formulario_configurar', 'destructive', 'marketing.configure', `PATCH ${SITES}/[siteId]/forms/[formId]`],
  ['marketing_formulario_testar', 'read', 'marketing.configure', `POST ${SITES}/[siteId]/forms/[formId]/test`],
  ['marketing_whatsapp_botao_criar', 'destructive', 'marketing.configure', `POST ${SITES}/[siteId]/whatsapp-buttons`],
  ['marketing_whatsapp_botao_configurar', 'destructive', 'marketing.configure', `PATCH ${SITES}/[siteId]/whatsapp-buttons/[buttonId]`],
  ['marketing_whatsapp_botao_ativar', 'destructive', 'marketing.configure', `PATCH ${SITES}/[siteId]/whatsapp-buttons/[buttonId]`],
  ['marketing_whatsapp_botao_testar', 'read', 'marketing.configure', `POST ${SITES}/[siteId]/whatsapp-buttons/[buttonId]/test`],
  ['marketing_pendencias_listar', 'read', 'marketing.view,marketing.configure', 'GET /[slug]/marketing/submissions'],
  ['marketing_pendencia_reprocessar', 'destructive', 'marketing.configure,funnel.create', 'POST /[slug]/marketing/submissions/[submissionId]/reprocess'],
  ['marketing_link_gerar', 'read', 'marketing.view,marketing.configure', 'POST /[slug]/marketing/links'],
  ['marketing_google_situacao', 'read', 'marketing.view,marketing.configure,marketing.manage_sends', `GET ${GOOGLE}`],
  ['marketing_google_contas_atualizar', 'write', 'marketing.configure', `POST ${GOOGLE}/connections/[connectionId]/accounts`],
  ['marketing_google_contas_escolher', 'destructive', 'marketing.configure', `PUT ${GOOGLE}/connections/[connectionId]/accounts`],
  ['marketing_google_acao_localizar', 'write', 'marketing.configure', `POST ${GOOGLE}/connections/[connectionId]/actions`],
  ['marketing_google_desconectar', 'destructive', 'marketing.configure', `DELETE ${GOOGLE}/connections/[connectionId]`],
  ['marketing_google_vinculo_criar', 'destructive', 'marketing.configure', `POST ${GOOGLE}/mappings`],
  ['marketing_google_vinculo_alterar', 'destructive', 'marketing.configure', `PATCH ${GOOGLE}/mappings/[mappingId]`],
  ['marketing_google_vinculo_ativar', 'destructive', 'marketing.manage_sends', `POST ${GOOGLE}/mappings/[mappingId]/activate`],
  ['marketing_google_vinculo_pausar', 'destructive', 'marketing.manage_sends,marketing.configure', `POST ${GOOGLE}/mappings/[mappingId]/pause`],
  ['marketing_google_envios_listar', 'read', 'marketing.view,marketing.manage_sends', `GET ${GOOGLE}/deliveries`],
  ['marketing_google_envio_ler', 'read', 'marketing.view,marketing.manage_sends', `GET ${GOOGLE}/deliveries/[deliveryId]`],
  ['marketing_google_envio_validar', 'destructive', 'marketing.manage_sends', `POST ${GOOGLE}/deliveries/[deliveryId]/validate`],
  ['marketing_google_envio_repetir', 'destructive', 'marketing.manage_sends', `POST ${GOOGLE}/deliveries/[deliveryId]/retry`],
  ['marketing_jornada_ler', 'read', 'marketing.view', 'GET /[slug]/leads/[id]/marketing'],
  ['marketing_campanhas_listar', 'read', 'marketing.view', 'GET /[slug]/marketing/campaigns'],
  ['marketing_config_ler', 'read', '', 'GET /[slug]/marketing/settings'],
  ['marketing_config_alterar', 'destructive', 'marketing.configure', 'PATCH /[slug]/marketing/settings'],
  ['marketing_autorizacao_ler', 'read', '', `GET ${CONTACT}/consents`],
  ['marketing_manifestacao_registrar', 'destructive', 'marketing.consent', `POST ${CONTACT}/consents`],
  ['marketing_autorizacao_revogar', 'destructive', 'marketing.consent', `POST ${CONTACT}/revoke`],
  ['marketing_privacidade_ler', 'read', 'marketing.privacy', `GET ${CONTACT}/privacy`],
  ['marketing_privacidade_excluir', 'destructive', 'marketing.privacy', `DELETE ${CONTACT}/privacy`],
]
const tool = (name: string) => MCP_TOOLS.find((item) => item.name === name)!

describe('ferramentas de Marketing', () => {
  it('metadados fixos das que espelham rotas e registro no domínio marketing', () => {
    const routes = marketingTools.filter((item) => item.kind === 'route') as RouteToolDef[]
    expect(routes.map((item) => [item.name, item.risco, item.permissoes.join(','), `${item.method} ${item.path}`])).toEqual(EXPECTED)
    for (const item of marketingTools) {
      expect(MCP_TOOLS).toContain(item)
      expect(item.dominio).toBe('marketing')
    }
  })

  it('a consulta dos eventos só é oferecida a quem vê ou configura o Marketing (ZC-95)', () => {
    const offered = (...granted: string[]) => {
      const auth = { canAny: (keys: readonly string[]) => keys.some((key) => granted.includes(key)) } as never
      return ['marketing_eventos_listar', 'marketing_eventos_opcoes', 'marketing_evento_ler', 'marketing_evento_versoes'].filter((name) => personCanUse(tool(name), auth)).length
    }
    expect([offered('marketing.view'), offered('marketing.configure'), offered('funnel.view'), offered()]).toEqual([4, 4, 0, 0])
  })

  it.each(['marketing_meta_whatsapp_', 'marketing_conversion_leads_'])('%s: nenhuma ferramenta da Meta recebe a credencial, comprova o canal ou confere um resultado incerto (ZC-100)', (prefix) => {
    const tools = marketingTools.filter((item) => item.name.startsWith(prefix)) as RouteToolDef[]
    expect(tools).toHaveLength(11)
    for (const item of tools) {
      expect(Object.keys(item.input.shape), item.name).not.toEqual(expect.arrayContaining(['credencial']))
      expect(item.path).not.toMatch(/reconnect|evidence|resolve/)
      if (item.risco === 'destructive') expect(toolDescriptor(item).inputSchema.required as string[], item.name).toContain('confirmar')
    }
  })

  it('nenhuma ferramenta alcança a credencial do site nem abre os dados de um recebimento (ZC-94)', () => {
    const paths = MCP_TOOLS.filter((item): item is RouteToolDef => item.kind === 'route').map((item) => item.path)
    expect(paths.filter((path) => path.startsWith(SITES) && path.includes('credential'))).toEqual([])
    expect(paths.filter((path) => /marketing\/submissions\/\[submissionId\](\/resolve)?$/.test(path))).toEqual([])
  })

  it('nenhuma ferramenta emite, consulta ou usa uma referência do WhatsApp (ZC-97)', () => {
    const routes = MCP_TOOLS.filter((item): item is RouteToolDef => item.kind === 'route')
    expect(routes.filter((item) => item.path.includes('referencias'))).toEqual([])
    expect(Object.keys(tool('marketing_whatsapp_botao_testar').input.shape)).toEqual(['siteId', 'buttonId', 'texto'])
  })

  it('validar com o Google exige o vínculo e a configuração que a pessoa confirmou (ZC-98)', () => {
    const { input } = tool('marketing_google_envio_validar') as RouteToolDef
    const id = 'a'.repeat(24)
    expect(input.safeParse({ deliveryId: id }).success).toBe(false)
    expect(input.safeParse({ deliveryId: id, vinculoId: id, configuracao: 1 }).success).toBe(true)
  })

  it('nenhuma ferramenta conecta uma conta Google: isso cria acesso e só acontece na tela (ZC-98)', () => {
    const paths = MCP_TOOLS.filter((item): item is RouteToolDef => item.kind === 'route').map((item) => item.path)
    expect(paths.filter((path) => /google-ads\/(connections\/authorize|callback)/.test(path))).toEqual([])
  })

  it('os prazos globais exigem a permissão da integração, também na execução', async () => {
    const save = tool('marketing_prazos_alterar')
    expect([save.risco, save.permissoes]).toEqual(['destructive', ['integrations.marketing.edit']])
    expect((toolDescriptor(save).inputSchema.required as string[])).toContain('confirmar')
    if (save.kind !== 'custom') throw new Error('esperava uma ferramenta custom')
    await expect(save.execute({} as never, { auth: { can: () => false } } as never)).rejects.toThrow(/perfil/)
  })

  it('o funil aceita os filtros da origem publicitária', () => {
    for (const name of ['funil_listar_leads', 'funil_tabela_leads']) {
      expect(Object.keys(tool(name).input.shape), name).toEqual(expect.arrayContaining(['origemMarketing', 'campanhaMarketing', 'tipoInteracao']))
    }
  })
})

it('painel só é oferecido com ambas as permissões',()=>{
 const panel=marketingTools.find(t=>t.name==='marketing_painel_consultar')!
 for(const keys of [[],['marketing.view'],['funnel.view'],['marketing.view','funnel.view']])expect(personCanUse(panel,{canAny:(list:string[])=>list.some(k=>keys.includes(k))} as never)).toBe(keys.length===2)
})
