import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ generateAi: vi.fn(), askJev: vi.fn() }))

vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generateAi }))
vi.mock('@/lib/ai/jev', () => ({ askJevSystemOne: mocks.askJev }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { chooseAffinities } from '@/features/classificador/services/affinity-suggestion-service'
import type { AiFeatureReady } from '@/features/classificador/services/ai-call'
import { AiProviderError } from '@/lib/ai/errors'

const candidates = [{ produtoA: 'a', produtoB: 'b', clientes: 3 }]
const describeProduct = (id: string) => ({ nome: id.toUpperCase(), categoria: null })
const ready = (patch: Partial<AiFeatureReady> = {}): AiFeatureReady => ({ provider: 'jev', model: 'jev-latest', variant: null, temperature: null, maxOutputTokens: null, instructions: 'x', fallbacks: [], ...patch })

beforeEach(() => vi.clearAllMocks())

describe('sugestão de produtos afins com provedor de reserva', () => {
  it('JEV falha no provedor: o fallback de texto escolhe os pares', async () => {
    mocks.askJev.mockRejectedValue(new AiProviderError('O JEV respondeu HTTP 500'))
    mocks.generateAi.mockResolvedValue({ ok: true, text: '[{"par":0,"justificativa":"Usados juntos"}]', durationMs: 1, usedFallback: false })
    const chosen = await chooseAffinities(ready({ fallbacks: [{ provider: 'openai', model: 'gpt-5', variant: null }] }), candidates, describeProduct, 'c1')
    expect(chosen).toEqual([{ ...candidates[0], justificativa: 'Usados juntos' }])
    expect(mocks.generateAi).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai', model: 'gpt-5', fallbacks: [] }))
  })

  it('JEV e o 1º fallback (texto) falham no provedor: o 2º fallback escolhe os pares', async () => {
    mocks.askJev.mockRejectedValue(new AiProviderError('O JEV respondeu HTTP 500'))
    mocks.generateAi
      .mockResolvedValueOnce({ ok: false, error: 'Cota', failure: 'provider', durationMs: 1, usedFallback: false })
      .mockResolvedValueOnce({ ok: true, text: '[{"par":0,"justificativa":"Juntos"}]', durationMs: 1, usedFallback: false })
    const chosen = await chooseAffinities(ready({ fallbacks: [{ provider: 'openai', model: 'gpt-5', variant: null }, { provider: 'vercel-gateway', model: 'openai/gpt-5', variant: null }] }), candidates, describeProduct, 'c1')
    expect(chosen).toEqual([{ ...candidates[0], justificativa: 'Juntos' }])
    expect(mocks.generateAi.mock.calls.map((call) => call[0].provider)).toEqual(['openai', 'vercel-gateway'])
  })

  it('resposta inválida do texto não aciona o fallback (JEV) e devolve sem sugestão', async () => {
    mocks.generateAi.mockResolvedValue({ ok: true, text: 'sem json', durationMs: 1, usedFallback: false })
    const chosen = await chooseAffinities(ready({ provider: 'openai', model: 'gpt-5', fallbacks: [{ provider: 'jev', model: 'jev-latest', variant: null }] }), candidates, describeProduct, 'c1')
    expect(chosen).toBeNull()
    expect(mocks.askJev).not.toHaveBeenCalled()
  })

  it('sem fallback, a falha do provedor devolve sem sugestão', async () => {
    mocks.askJev.mockRejectedValue(new AiProviderError('O JEV respondeu HTTP 500'))
    expect(await chooseAffinities(ready(), candidates, describeProduct, 'c1')).toBeNull()
    expect(mocks.generateAi).not.toHaveBeenCalled()
  })
})
