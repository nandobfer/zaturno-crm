import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-70: `onAttempt` do `generateAi` — rastro técnico de cada tentativa (log do Simulador), sem mudar o resultado. */

const mocks = vi.hoisted(() => ({ generateText: vi.fn(), prepare: vi.fn(), usage: vi.fn() }))

vi.mock('ai', () => ({ generateText: mocks.generateText }))
vi.mock('@/lib/ai/model', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ai/model')>()), prepareLanguageModel: mocks.prepare }))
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
  mocks.prepare.mockImplementation(async (provider: string) => ({ model: { provider }, apiKeyId: 'key_x', takeStepCost: () => null, dispose: async () => undefined }))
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
    expect(attempts[1]!.passos[0]!.ferramentas).toEqual([{ nome: 'buscar_produtos', entrada: { termo: 'pneu' }, saida: { produtos: [{ id: 'p1', nome: 'Pneu 295' }] }, durationMs: null }])
    expect(attempts[1]!.passos[1]).toMatchObject({ texto: 'fim', finishReason: 'stop' })
    expect(JSON.stringify(attempts)).not.toContain('key_x')
  })

  it('cada ferramenta executada registra a própria duração, sem mudar o que ela devolve', async () => {
    let now = 1_000
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const execute = vi.fn(async (input: { termo: string }) => {
      now += 250
      return { produtos: [{ id: 'p1', nome: `Pneu ${input.termo}` }] }
    })
    let returned: unknown
    mocks.generateText.mockImplementationOnce(async (args: { tools: Record<string, { execute: (input: unknown, options: { toolCallId: string }) => Promise<unknown> }> }) => {
      returned = await args.tools.buscar_produtos!.execute({ termo: '295' }, { toolCallId: 't1' })
      return { text: 'ok', steps, totalUsage: {} }
    })
    const attempts: AiAttemptTrace[] = []
    await generateAi({ ...base, tools: { buscar_produtos: { execute } } as never, onAttempt: (attempt) => attempts.push(attempt) })
    spy.mockRestore()
    expect(returned).toEqual({ produtos: [{ id: 'p1', nome: 'Pneu 295' }] })
    expect(execute).toHaveBeenCalledWith({ termo: '295' }, { toolCallId: 't1' })
    expect(attempts[0]!.passos[0]!.ferramentas[0]).toMatchObject({ nome: 'buscar_produtos', durationMs: 250 })
  })

  it('sem observador, as ferramentas passam sem embrulho', async () => {
    const execute = vi.fn(async () => ({}))
    const tools = { buscar_produtos: { execute } }
    mocks.generateText.mockResolvedValueOnce({ text: 'ok', steps: [], totalUsage: {} })
    await generateAi({ ...base, tools: tools as never })
    expect(mocks.generateText.mock.calls[0]![0].tools).toBe(tools)
  })

  it('observador que lança não altera o resultado; sem observador, o resultado é o mesmo', async () => {
    mocks.generateText.mockResolvedValue({ text: 'ok', steps, totalUsage: {} })
    const withThrowing = await generateAi({ ...base, onAttempt: () => { throw new Error('boom') } })
    const without = await generateAi(base)
    expect({ ...withThrowing, durationMs: 0 }).toEqual({ ...without, durationMs: 0 })
    expect(withThrowing).toMatchObject({ ok: true, text: 'ok' })
  })
})

describe('generateAi — usuário final (ZC-84)', () => {
  it('a empresa do consumo vai como usuário final em toda tentativa, inclusive na reserva', async () => {
    mocks.generateText.mockRejectedValueOnce(new AiProviderError('Fora do ar')).mockResolvedValueOnce({ text: 'ok', steps: [], totalUsage: {} })
    await generateAi({ ...base, usage: { feature: 'summary', companyId: 'C1' }, fallbacks: [{ provider: 'anthropic', model: 'claude', variant: null }] })
    expect(mocks.prepare).toHaveBeenCalledTimes(2)
    expect(mocks.prepare.mock.calls.map((call) => call[4])).toEqual(['c1', 'c1'])
  })

  it('sem empresa, não informa o usuário final', async () => {
    mocks.generateText.mockResolvedValueOnce({ text: 'ok', steps: [], totalUsage: {} })
    await generateAi({ ...base, usage: { feature: 'assistant-title' } })
    expect(mocks.prepare.mock.calls[0]![4]).toBeUndefined()
  })
})

describe('generateAi — tentativa em andamento e fontes (ZC-85)', () => {
  it('onAttemptStart recebe o principal e depois a reserva, na ordem, antes de cada chamada', async () => {
    const seen: string[] = []
    mocks.generateText.mockImplementationOnce(async () => {
      seen.push('chamada')
      throw new AiProviderError('Fora do ar')
    }).mockImplementationOnce(async () => {
      seen.push('chamada')
      return { text: 'ok', steps: [], totalUsage: {} }
    })
    await generateAi({ ...base, fallbacks: [{ provider: 'anthropic', model: 'claude', variant: 'high' }], onAttemptStart: (choice, index) => seen.push(`${index}:${choice.provider}/${choice.model}`) })
    expect(seen).toEqual(['0:openai/gpt-5', 'chamada', '1:anthropic/claude', 'chamada'])
  })

  it('devolve as fontes de URL da resposta, sem repetir o endereço; observador que lança não afeta', async () => {
    mocks.generateText.mockResolvedValueOnce({
      text: 'ok',
      steps: [],
      totalUsage: {},
      sources: [
        { type: 'source', sourceType: 'url', id: 's1', url: 'https://a.com', title: 'A' },
        { type: 'source', sourceType: 'url', id: 's2', url: 'https://a.com', title: 'A de novo' },
        { type: 'source', sourceType: 'document', id: 's3', title: 'PDF' },
        { type: 'source', sourceType: 'url', id: 's4', url: 'https://b.com' },
      ],
    })
    const result = await generateAi({ ...base, onAttemptStart: () => { throw new Error('observador') } })
    expect(result).toMatchObject({ ok: true, sources: [{ url: 'https://a.com', titulo: 'A' }, { url: 'https://b.com', titulo: null }] })
  })
})

describe('generateAi — falha passageira (ZC-85)', () => {
  const apiError = (statusCode: number) => Object.assign(new Error(`HTTP ${statusCode}`), { name: 'AI_APICallError', statusCode, isRetryable: statusCode >= 500 || statusCode === 429 })

  it('5xx e tempo-limite são passageiros; recusa (4xx) e limite de uso (429) não', async () => {
    const run = async (error: unknown) => {
      mocks.generateText.mockRejectedValueOnce(error)
      const result = await generateAi(base)
      return result.ok ? null : result.transient
    }
    expect(await run(apiError(503))).toBe(true)
    expect(await run(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))).toBe(true)
    expect(await run(apiError(400))).toBe(false)
    expect(await run(apiError(429))).toBe(false)
  })

  it('onSteps recebe os passos da tentativa que respondeu', async () => {
    mocks.generateText.mockResolvedValueOnce({ text: 'ok', steps, totalUsage: {} })
    const seen: unknown[] = []
    await generateAi({ ...base, onSteps: (value) => seen.push(...value) })
    expect(seen).toEqual(steps)
  })
})
