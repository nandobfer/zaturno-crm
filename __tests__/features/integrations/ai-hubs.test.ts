import { describe, expect, it } from 'vitest'
import { integrationsRegistry } from '@/features/integrations/registry/definitions'
import { INTEGRATIONS, getIntegrationDef } from '@/lib/integrations/catalog'
import { permissionFor } from '@/lib/integrations/authorize'

/**
 * ZC-75: "Inteligência artificial" vira "Provedores de IA" (`ai_providers`, em `provedores-ia`) e "Agentes" (`ai`, em
 * `ia`), do módulo /ia da biblioteca, sem perder endereço nem acesso.
 */
describe('Provedores de IA e Agentes', () => {
  it('a lista principal tem as duas e não tem mais "Inteligência artificial"; os provedores são filhos de Provedores de IA', () => {
    const top = INTEGRATIONS.filter((def) => !def.parent).map((def) => def.name)
    expect(top).toContain('Provedores de IA')
    expect(top).toContain('Agentes')
    expect(top).not.toContain('Inteligência artificial')
    expect(INTEGRATIONS.filter((def) => def.parent === 'ai_providers').map((def) => def.id)).toEqual(['ai_opencode', 'ai_gemini', 'ai_anthropic', 'ai_openai', 'ai_deepseek', 'ai_opencode_go', 'ai_command_code', 'ai_jev', 'ai_vercel_gateway'])
  })

  it.each([
    [['ai'], '/administracao/integracoes/ia'],
    [['ai', 'agente-vendedor'], '/administracao/integracoes/ia/agente-vendedor'],
    [['ai', 'provedores'], '/administracao/integracoes/provedores-ia'],
    [['ai_gemini', 'consumo'], '/administracao/integracoes/provedores-ia/gemini/consumo'],
    [['ai_jev'], '/administracao/integracoes/provedores-ia/jev'],
  ])('o endereço antigo %j redireciona para %s', (slug, to) => {
    expect(integrationsRegistry.match(slug)).toEqual({ kind: 'redirect', to })
  })

  it('os endereços novos abrem a integração certa', () => {
    expect(integrationsRegistry.match(['ia', 'assistente'])).toMatchObject({ kind: 'integration', id: 'ai' })
    expect(integrationsRegistry.match(['provedores-ia'])).toMatchObject({ kind: 'integration', id: 'ai_providers' })
    expect(integrationsRegistry.match(['provedores-ia', 'openai', 'modelos'])).toMatchObject({ kind: 'integration', id: 'ai_openai' })
  })

  it('as permissões são as da IA de sempre; um provedor customizado herda as de Provedores de IA', () => {
    for (const id of ['ai_providers', 'ai', 'ai_openai'] as const) {
      const def = getIntegrationDef(id)
      expect([permissionFor('view', def), permissionFor('edit', def), permissionFor('reveal', def), permissionFor('explore', def)], id).toEqual(['integrations.ai.view', 'integrations.ai.edit', 'integrations.ai.edit', 'integrations.ai.explore'])
    }
    const custom = { id: 'ai_custom_meu-llm', parent: 'ai_providers' }
    expect([permissionFor('view', custom), permissionFor('edit', custom), permissionFor('test', custom)]).toEqual(['integrations.ai.view', 'integrations.ai.edit', 'integrations.ai.view'])
    expect(permissionFor('edit', { id: 'solta' })).toBeNull()
  })
})
