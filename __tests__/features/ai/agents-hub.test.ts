import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ features: {} as Record<string, { enabled: boolean; available: boolean }> }))

vi.mock('@/features/ai/server/settings', () => ({
  getAiFeature: vi.fn(async (feature: string) => {
    const item = state.features[feature] ?? { enabled: false, available: false }
    return { settings: { enabled: item.enabled }, availability: { available: item.available, reason: item.available ? null : 'Gemini não está configurado' } }
  }),
}))

import { testAgentsHub, zaturnoAgentChecks } from '@/features/ai/server/agents-hub'
import { AI_FEATURE_IDS } from '@/features/ai/constants'

const run = () => testAgentsHub({ id: 'ai', emit: vi.fn(), signal: new AbortController().signal })

beforeEach(() => {
  state.features = {}
})

/** ZC-75: o teste da página "Agentes" é o `aiAgentsTester` da biblioteca sobre as configurações de IA do Zaturno. */
describe('teste da página "Agentes"', () => {
  it('confere cada configuração de IA do Zaturno', async () => {
    expect((await zaturnoAgentChecks()).map((check) => check.label)).toHaveLength(AI_FEATURE_IDS.length)
  })

  it('todas as ligadas disponíveis: verde', async () => {
    state.features = { 'sales-agent': { enabled: true, available: true }, summary: { enabled: true, available: true } }
    expect(await run()).toBe('2 agente(s) disponível(is)')
  })

  it('parte disponível: amarelo, com a contagem', async () => {
    state.features = { 'sales-agent': { enabled: true, available: true }, summary: { enabled: true, available: false } }
    expect(await run()).toEqual({ status: 'warn', message: '1 de 2 agente(s) disponível(is)' })
  })

  it('nenhuma ligada disponível: erro que aponta para Provedores de IA; nenhuma ligada: amarelo', async () => {
    state.features = { summary: { enabled: true, available: false } }
    await expect(run()).rejects.toThrow('confira os provedores em Provedores de IA')
    state.features = {}
    expect(await run()).toEqual({ status: 'warn', message: 'Nenhum agente ligado' })
  })
})
