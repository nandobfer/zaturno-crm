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
const EXPECTED = [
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
