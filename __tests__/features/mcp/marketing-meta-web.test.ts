import { describe, expect, it } from 'vitest'
import { MCP_TOOLS } from '@/features/mcp/tools'
import type { RouteToolDef } from '@/features/mcp/tools/define'
import { marketingMetaWebTools } from '@/features/mcp/tools/marketing-meta-web'
import { toolDescriptor } from '@/features/mcp/server/handler'

/** ZC-99: as ferramentas da Meta Ads espelham as rotas reais e nunca alcançam a credencial. */

const META = '/[slug]/marketing/meta-ads/connections'
const CONVERSION = '/[slug]/leads/[id]/marketing/conversions/[conversionId]'
const EXPECTED = [
  ['listar', 'read', 'marketing.view,marketing.configure', `GET ${META}`],
  ['ler', 'read', 'marketing.view,marketing.configure', `GET ${META}/[connectionId]`],
  ['opcoes', 'read', 'marketing.view,marketing.configure', `GET ${META}/options`],
  ['configurar', 'destructive', 'marketing.configure', `PATCH ${META}/[connectionId]`],
  ['verificar', 'destructive', 'marketing.configure', `POST ${META}/[connectionId]/verify`],
  ['diagnostico', 'read', 'marketing.view', `GET ${META}/[connectionId]/diagnostics`],
  ['simular', 'read', 'marketing.view', `POST ${CONVERSION}/meta-ads/simulate`],
  ['testar', 'destructive', 'marketing.manage_sends', `POST ${META}/[connectionId]/test`],
  ['ativar', 'destructive', 'marketing.manage_sends', `POST ${META}/[connectionId]/activate`],
  ['pausar', 'destructive', 'marketing.manage_sends', `POST ${META}/[connectionId]/pause`],
  ['reprocessar', 'destructive', 'marketing.manage_sends', `POST ${CONVERSION}/meta/[deliveryId]/reprocess`],
]
const tools = marketingMetaWebTools as RouteToolDef[]

describe('ferramentas da Meta Ads', () => {
  it('metadados fixos e registro no catálogo', () => {
    expect(tools.map((item) => [item.name.replace('marketing_meta_web_', ''), item.risco, item.permissoes.join(','), `${item.method} ${item.path}`])).toEqual(EXPECTED)
    for (const item of tools) {
      expect(item).toMatchObject({ kind: 'route', dominio: 'marketing' })
      expect(MCP_TOOLS).toContain(item)
    }
  })

  it.each(tools.map((item) => [item.name, item] as const))('%s aponta para um handler que existe', async (_name, item) => {
    expect(typeof ((await item.load()) as unknown as Record<string, unknown>)[item.method]).toBe('function')
  })

  it('nenhuma recebe credencial, revoga, informa canal ou confere; as destrutivas pedem confirmação', () => {
    for (const item of tools) {
      const { inputSchema } = toolDescriptor(item)
      expect(JSON.stringify(inputSchema), item.name).not.toMatch(/credencial/i)
      expect(item.path).not.toMatch(/reconnect|revoke|evidence|resolve/)
      if (item.risco === 'destructive') expect(inputSchema.required as string[], item.name).toContain('confirmar')
    }
  })
})
