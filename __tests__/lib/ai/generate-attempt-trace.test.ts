import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-70: `onAttempt` do `generateAi` — rastro técnico de cada tentativa (log do Simulador), sem mudar o resultado. */

const mocks = vi.hoisted(() => ({ generateText: vi.fn(), prepare: vi.fn(), usage: vi.fn() }))

vi.mock('ai', () => ({ generateText: mocks.generateText }))
vi.mock('@/lib/ai/provider-clients', () => ({ prepareLanguageModel: mocks.prepare }))
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: mocks.usage }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/ai/pricing/record', () => ({ callCostFields: vi.fn(async () => ({ listCost: { usd: 0.01 }, tokenDetails: {}, billing: null })) }))

import { generateAi, type AiAttemptTrace } from '@/lib/ai/generate'
import { AiProviderError } from '@/lib/ai/errors'

const base = { provider: 'openai' as const, model: 'gpt-5', instructions: 'x', prompt: 'y', usage: { feature: 'sales-agent', companyId: 'c1' } }
const steps = [
  { text: '', finishReason: 'tool-calls', usage: { inputTokens: 100, outputTokens: 10 }, toolCalls: [{ toolCallId: 't1', toolName: 'buscar_produtos', input: { termo: 'pneu' } }], toolResults: [{ toolCallId: 't1', toolName: 'buscar_produtos', output: { produtos: [{ id: 'p1', nome: 'Pneu 295' }] } }] },
  { text: 'fim', finishReason: 'stop', usage: { inputTokens: 120, outputTokens: 20 }, toolCalls: [], toolResults: [] },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.prepare.mockImplementation(async (provider: string) => ({ model: { provider }, apiKeyId: 'key_x', dispose: async () => undefined }))
})

describe('generateAi — onAttempt', () => {
  it('uma tentativa por provedor (principal e reserva), com tokens e passos com ferramentas completas', async () => {
    mocks.generateText.mockRejectedValueOnce(new AiProviderError('Fora do ar')).mockResolvedValueOnce({ text: 'ok', steps, totalUsage: { inputTokens: 220, outputTokens: 30 } })
    const attempts: AiAttemptTrace[] = []
    const result = await generateAi({ ...base, fallbacks: [{ provider: 'anthropic', model: 'claude', variant: null }], onAttempt: (attempt) => attempts.push(attempt) })
    expect(result).toMatchObject({ ok: true, usedFallback: true })
    expect(attempts).toHaveLength(2)
    expect(attempts[0]).toMatchObject({ provider: 'openai', model: 'gpt-5', reserva: false, ok: false, erro: 'Fora do ar', passos: [] })
    expect(attempts[1]).toMatchObject({ provider: 'anthropic', model: 'claude', reserva: true, ok: true, tokens: { input: 220, output: 30 } })
    expect(attempts[1]!.passos[0]!.ferramentas).toEqual([{ nome: 'buscar_produtos', entrada: { termo: 'pneu' }, saida: { produtos: [{ id: 'p1', nome: 'Pneu 295' }] } }])
    expect(attempts[1]!.passos[1]).toMatchObject({ texto: 'fim', finishReason: 'stop' })
    expect(JSON.stringify(attempts)).not.toContain('key_x')
  })

  it('observador que lança não altera o resultado; sem observador, o resultado é o mesmo', async () => {
    mocks.generateText.mockResolvedValue({ text: 'ok', steps, totalUsage: {} })
    const withThrowing = await generateAi({ ...base, onAttempt: () => { throw new Error('boom') } })
    const without = await generateAi(base)
    expect({ ...withThrowing, durationMs: 0 }).toEqual({ ...without, durationMs: 0 })
    expect(withThrowing).toMatchObject({ ok: true, text: 'ok' })
  })
})
