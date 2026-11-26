import { describe, expect, it } from 'vitest'
import { whatsappWebTools } from '@/features/mcp/tools/whatsapp-web'
import { MCP_TOOLS } from '@/features/mcp/tools'
import type { RouteToolDef } from '@/features/mcp/tools/define'

/** ZC-47: ferramentas do WhatsApp Web espelham as rotas reais com o mesmo risco e a mesma permissão (R3). */

const BASE = 'settings/whatsapp/web/instances'
const EXPECTED: Array<[string, string, string, string]> = [
  ['configuracoes_whatsapp_web_instancias', 'read', 'settings.whatsapp.view', `GET /[slug]/${BASE}`],
  ['configuracoes_whatsapp_web_instancia_criar', 'write', 'settings.whatsapp.edit', `POST /[slug]/${BASE}`],
  ['configuracoes_whatsapp_web_instancia_conectar', 'write', 'settings.whatsapp.edit', `POST /[slug]/${BASE}/[instanceId]/connect`],
  ['configuracoes_whatsapp_web_instancia_renomear', 'write', 'settings.whatsapp.edit', `PUT /[slug]/${BASE}/[instanceId]`],
  ['configuracoes_whatsapp_web_instancia_reiniciar', 'write', 'settings.whatsapp.edit', `POST /[slug]/${BASE}/[instanceId]/restart`],
  ['configuracoes_whatsapp_web_instancia_ativar', 'destructive', 'settings.whatsapp.select', `PUT /[slug]/${BASE}/[instanceId]/active`],
  ['configuracoes_whatsapp_web_instancia_desconectar', 'destructive', 'settings.whatsapp.edit', `POST /[slug]/${BASE}/[instanceId]/logout`],
  ['configuracoes_whatsapp_web_instancia_excluir', 'destructive', 'settings.whatsapp.edit', `DELETE /[slug]/${BASE}/[instanceId]`],
  ['configuracoes_whatsapp_web_instancia_sincronizar_historico', 'write', 'settings.whatsapp.edit', `POST /[slug]/${BASE}/[instanceId]/history-sync`],
  ['configuracoes_whatsapp_web_instancia_confirmacao_leitura_salvar', 'write', 'settings.whatsapp.edit', `PUT /[slug]/${BASE}/[instanceId]/read-receipt`],
  ['configuracoes_whatsapp_web_instancia_resposta_celular_salvar', 'write', 'settings.whatsapp.edit', `PUT /[slug]/${BASE}/[instanceId]/phone-reply`],
  ['configuracoes_whatsapp_web_instancia_leads_salvar', 'write', 'settings.whatsapp.edit', `PUT /[slug]/${BASE}/[instanceId]/leads`],
]

describe('ferramentas do WhatsApp Web', () => {
  it('metadados fixos: nome, risco, permissão e rota espelhada; todas registradas e sem segredo', () => {
    const tools = whatsappWebTools as RouteToolDef[]
    expect(tools.map((tool) => [tool.name, tool.risco, tool.permissoes.join(','), `${tool.method} ${tool.path}`])).toEqual(EXPECTED)
    for (const tool of tools) {
      expect(MCP_TOOLS).toContain(tool)
      expect(tool.segredos ?? []).toEqual([])
      expect(tool.description).not.toMatch(/Evolution/)
    }
  })

  it('a conversa pelo WhatsApp Web também tem ferramenta (abrir sem template)', () => {
    const open = MCP_TOOLS.find((tool) => tool.name === 'atendimento_abrir_conversa_whatsapp_web') as RouteToolDef
    expect([open.risco, open.permissoes, `${open.method} ${open.path}`]).toEqual(['write', ['conversations.reply'], 'POST /[slug]/contacts/[contactId]/conversation/open'])
  })
})
