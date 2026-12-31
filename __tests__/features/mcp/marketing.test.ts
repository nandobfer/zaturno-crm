import { describe, expect, it } from 'vitest'
import { marketingTools } from '@/features/mcp/tools/marketing'
import { MCP_TOOLS } from '@/features/mcp/tools'
import type { RouteToolDef } from '@/features/mcp/tools/define'
import { toolDescriptor } from '@/features/mcp/server/handler'

/** ZC-93: as ferramentas de Marketing espelham as rotas reais; as que mudam autorização ou apagam dado são destrutivas. */

const CONTACT = '/[slug]/contacts/[contactId]/marketing'
const EXPECTED = [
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
