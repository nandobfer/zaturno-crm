import { describe, expect, it } from 'vitest'
import { agentTabHref, ZATURNO_AI_AGENTS } from '@/features/ai/agents'
import { AI_FEATURE_IDS, AI_PATH, AI_TABS } from '@/features/ai/constants'

/** ZC-75: os agentes do Zaturno no core de agentes da biblioteca, com as chaves de configuração de sempre. */
describe('agentes do Zaturno (defineAiAgent)', () => {
  it('cada configuração salva (ai_feature_settings) pertence a exatamente um agente', () => {
    const keys = ZATURNO_AI_AGENTS.all().flatMap((agent) => agent.settingsKeys)
    expect([...keys].sort()).toEqual([...AI_FEATURE_IDS].sort())
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('os agentes são as abas da página "Agentes" (os ids de antes), e "Custos por agente" é a aba sem agente', () => {
    expect(ZATURNO_AI_AGENTS.all().map((agent) => agent.id)).toEqual(AI_TABS.filter((tab) => tab !== 'custos'))
  })

  it('o Atendente, o Garimpeiro e o Assistente exigem ferramentas; o Classificador aceita o JEV', () => {
    const requirements = Object.fromEntries(ZATURNO_AI_AGENTS.all().map((agent) => [agent.id, agent.requirements ?? {}]))
    expect(requirements['agente-vendedor']).toEqual({ needsTools: true })
    expect(requirements['agente-garimpeiro']).toEqual({ needsTools: true })
    expect(requirements.assistente).toEqual({ needsTools: true })
    expect(requirements['agente-classificador']).toEqual({ allowJev: true })
    expect(requirements.resumo).toEqual({})
  })

  it('o link de uma configuração leva à aba do agente dono; chave desconhecida não tem link', () => {
    expect(agentTabHref('classificador-weights', AI_PATH)).toBe('/administracao/integracoes/ia/agente-classificador')
    expect(agentTabHref('assistant', AI_PATH)).toBe('/administracao/integracoes/ia/assistente')
    expect(agentTabHref('nao-existe', AI_PATH)).toBeNull()
  })
})
