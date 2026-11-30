import { describe, expect, it, vi } from 'vitest'

const docs = vi.hoisted(() => [] as Array<{ feature: string; settings: Record<string, unknown> }>)

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({ AiFeatureSettings: { find: () => ({ lean: async () => docs }) } }))

import { customProviderUsages, describeProviderPath, providerPaths } from '@/features/ai/server/custom-provider-usages'

const CUSTOM = 'custom-meu-llm' as const

/** ZC-75: a confirmação da exclusão de um provedor customizado lista onde ele é usado, com o link da aba do agente. */
describe('onde um provedor customizado é usado', () => {
  it('acha o provedor no principal, nas reservas, no título e na verificação de robô', () => {
    const settings = {
      provider: CUSTOM,
      fallbacks: [{ provider: 'openai' }, { provider: CUSTOM }],
      title: { provider: CUSTOM },
      robo: { fonte: 'provedor', provider: CUSTOM },
    }
    expect(providerPaths(settings, CUSTOM)).toEqual(['', 'fallbacks.1', 'title', 'robo'])
    expect(['', 'fallbacks.1', 'title', 'robo', 'jev.fallbacks.0'].map(describeProviderPath)).toEqual(['principal', 'reserva 2', 'título da conversa', 'verificação de robô', 'decisão do JEV, reserva 1'])
  })

  it('devolve cada configuração que usa o provedor, com o rótulo e a aba do agente; as outras ficam de fora', async () => {
    docs.splice(0, docs.length, { feature: 'sales-agent', settings: { provider: 'gemini', fallbacks: [{ provider: CUSTOM }] } }, { feature: 'classificador-weights', settings: { provider: CUSTOM } }, { feature: 'summary', settings: { provider: 'openai' } })
    expect(await customProviderUsages(CUSTOM)).toEqual([
      { label: 'Agente Atendente (reserva 1)', href: '/administracao/integracoes/ia/agente-vendedor' },
      { label: expect.stringContaining('(principal)'), href: '/administracao/integracoes/ia/agente-classificador' },
    ])
  })
})
