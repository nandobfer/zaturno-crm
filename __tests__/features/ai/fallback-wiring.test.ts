import { beforeEach, describe, expect, it, vi } from 'vitest'

/** O fallback salvo em cada uso chega às chamadas de IA (Resumo, Classificador e Agente Vendedor). */

const mocks = vi.hoisted(() => ({
  generateAi: vi.fn(),
  settings: {} as Record<string, unknown>,
  createJevPort: vi.fn(() => ({ decideTurn: vi.fn() })),
}))

vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generateAi }))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: vi.fn(async () => ({ settings: mocks.settings })),
  availabilityOf: vi.fn(async () => ({ available: true, reason: null })),
}))
vi.mock('@/features/sales-agent/services/jev-decision-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/sales-agent/services/jev-decision-service')>()),
  createJevDecisionPort: mocks.createJevPort,
}))

import { summarizeLine } from '@/features/ai/server/summary'
import { generateText, readyFeature } from '@/features/classificador/services/ai-call'
import { agentBrainSettings, agentJevPort } from '@/features/sales-agent/services/agent-ai-settings'
import { DEFAULT_SALES_AGENT_FEATURE, DEFAULT_SUMMARY_FEATURE, DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE } from '@/features/ai/schemas'

const reserva = { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null }
const segunda = { provider: 'vercel-gateway' as const, model: 'openai/gpt-5', variant: 'high' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.generateAi.mockResolvedValue({ ok: true, text: 'Linha', durationMs: 1, usedFallback: false })
})

describe('Resumo', () => {
  it('summarizeLine repassa a lista de fallbacks salva, na ordem', async () => {
    mocks.settings = { ...DEFAULT_SUMMARY_FEATURE, enabled: true, provider: 'openai', model: 'gpt-5', fallbacks: [reserva, segunda] }
    await summarizeLine('texto longo', 80, 'c1')
    expect(mocks.generateAi.mock.calls.map((call) => call[0].fallbacks)).toEqual([[reserva, segunda]])
  })

  it('item incompleto não é repassado', async () => {
    mocks.settings = { ...DEFAULT_SUMMARY_FEATURE, enabled: true, provider: 'openai', model: 'gpt-5', fallbacks: [{ provider: 'anthropic', model: null, variant: null }, segunda] }
    await summarizeLine('texto', 80, 'c1')
    expect(mocks.generateAi.mock.calls[0]![0].fallbacks).toEqual([segunda])
  })
})

describe('subagentes de texto do Classificador', () => {
  it('readyFeature leva o fallback e generateText o repassa ao generateAi', async () => {
    mocks.settings = { ...DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE, enabled: true, provider: 'openai', model: 'gpt-5', fallbacks: [reserva] }
    const ready = await readyFeature('classificador-weights')
    expect(ready?.fallbacks).toEqual([reserva])
    await generateText('classificador-weights', ready!, 'prompt', 'c1')
    expect(mocks.generateAi).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai', fallbacks: [reserva] }))
  })
})

describe('Agente Vendedor (turno real e simulador)', () => {
  const settings = { ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'openai' as const, model: 'gpt-5', fallbacks: [reserva, segunda], jev: { enabled: true, model: 'jev-latest', fallbacks: [{ provider: 'jev' as const, model: 'jev-preview', variant: null }, { provider: 'jev' as const, model: 'jev-old', variant: null }] } }

  it('o cérebro recebe a lista de provedores de reserva', () => {
    expect(agentBrainSettings(settings, 'c1')).toMatchObject({ provider: 'openai', model: 'gpt-5', fallbacks: [reserva, segunda], companyId: 'c1' })
    expect(agentBrainSettings({ ...settings, fallbacks: [] }, 'c1').fallbacks).toEqual([])
  })

  it('a porta do JEV recebe os modelos de reserva em ordem; desligado, sem porta', () => {
    expect(agentJevPort(settings, 'c1')).not.toBeNull()
    expect(mocks.createJevPort).toHaveBeenCalledWith({ model: 'jev-latest', fallbackModels: ['jev-preview', 'jev-old'], companyId: 'c1' })
    expect(agentJevPort({ ...settings, jev: { ...settings.jev, enabled: false } }, 'c1')).toBeNull()
  })
})
