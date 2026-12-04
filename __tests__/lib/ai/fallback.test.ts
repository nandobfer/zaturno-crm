import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ generateText: vi.fn(), prepare: vi.fn(), usage: vi.fn(), transcribe: vi.fn(), prepareTranscription: vi.fn(), pricers: [] as Array<{ provider: string; model: string }> }))

vi.mock('ai', () => ({ generateText: mocks.generateText, experimental_transcribe: mocks.transcribe }))
vi.mock('@/lib/ai/model', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ai/model')>()), prepareLanguageModel: mocks.prepare, prepareTranscriptionModel: mocks.prepareTranscription }))
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: mocks.usage }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }))
// Custo de tabela (ZC-63): US$ 1 por 1M de entrada e US$ 2 por 1M de saída, com a faixa de contexto acima de 1.000
// tokens de entrada cobrando o dobro (para provar que a faixa vale por etapa); o Go usa o `list_cost` informado.
vi.mock('@/lib/ai/pricing/server', async () => {
  const { listCostOf, reportedListCost } = await import('@/lib/ai/pricing/compute')
  const price = { source: 'models.dev' as const, catalogAt: null, tiers: [{ maxContext: 1000, rates: { inputPerMTok: 1, outputPerMTok: 2, cacheReadPerMTok: null, cacheWritePerMTok: null } }, { maxContext: null, rates: { inputPerMTok: 2, outputPerMTok: 4, cacheReadPerMTok: null, cacheWritePerMTok: null } }] }
  return {
    createStepPricer: async ({ provider, model }: { provider: string; model: string }) => {
      mocks.pricers.push({ provider, model })
      if (provider === 'opencode-go') return { price: (_t: unknown, _a: Date, billing?: { listCostUsd: number | null } | null) => reportedListCost(billing?.listCostUsd, 'opencode-go-response') }
      return { price: (tokens: Parameters<typeof listCostOf>[0]) => listCostOf(tokens, price) }
    },
  }
})

import { adaptMessagesFor, generateAi, UNSUPPORTED_ATTACHMENT_TEXT } from '@/lib/ai/generate'
import { AiInvalidResponseError, AiProviderError } from '@/lib/ai/errors'
import { allFailedMessage, classifyAiFailure, runWithAiFallback } from '@/lib/ai/fallback'
import { transcribeAi } from '@/lib/ai/transcribe'
import { getAiProvider } from '@/lib/ai/providers'
import { AiKeysExhaustedError } from '@/lib/ai/errors'

/** Modelo preparado cujo `apiKeyId` muda durante a geração (rodízio com troca em falha). */
function rotatingPrepared(first: string, after: string) {
  let current = first
  return {
    switchKey: () => {
      current = after
    },
    prepared: {
      model: {},
      providerOptions: {},
      get apiKeyId() {
        return current
      },
      takeStepCost: () => null, dispose: async () => undefined,
    },
  }
}

const apiError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { name: 'AI_APICallError', statusCode: status })
const base = { provider: 'openai' as const, model: 'gpt-5', instructions: 'x', prompt: 'y', usage: { feature: 'summary', companyId: 'c1' } }
const fallback = { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null }
const fallbacks = [fallback]
const providerFail = (error: string) => ({ ok: false as const, error, failure: 'provider' as const })

beforeEach(() => {
  mocks.pricers.length = 0
  vi.clearAllMocks()
  mocks.prepare.mockImplementation(async (provider: string) => ({ model: { provider }, apiKeyId: provider === 'openai' ? 'key_aaaaaaaaaaaaaaaaaa' : null, takeStepCost: () => null, dispose: async () => undefined }))
})

describe('classifyAiFailure', () => {
  it('cancelamento por quem chamou não aciona o fallback, mesmo que o erro pareça do provedor', () => {
    const controller = new AbortController()
    controller.abort()
    expect(classifyAiFailure(apiError(500), controller.signal)).toBe('aborted')
  })

  it('resposta inválida (tipada) não aciona; erros do provedor acionam', () => {
    expect(classifyAiFailure(new AiInvalidResponseError('sem respostas'))).toBe('invalid')
    expect(classifyAiFailure(Object.assign(new Error('x'), { name: 'AI_NoSuchToolError' }))).toBe('invalid')
    expect(classifyAiFailure(apiError(429))).toBe('provider')
    expect(classifyAiFailure(apiError(401))).toBe('provider')
    expect(classifyAiFailure(new AiProviderError('OpenAI sem chave de API em uso'))).toBe('provider')
    expect(classifyAiFailure(new Error('fetch failed'))).toBe('provider')
  })
})

describe('runWithAiFallback', () => {
  const primary = { provider: 'openai' as const, model: 'gpt-5' }
  const chain = [
    { provider: 'anthropic' as const, model: 'claude-sonnet' },
    { provider: 'gemini' as const, model: 'gemini-3-flash' },
    { provider: 'vercel-gateway' as const, model: 'openai/gpt-5' },
  ]

  it('canFallback falso mantém a falha do principal', async () => {
    const attempt = vi.fn(async () => providerFail('cota'))
    const result = await runWithAiFallback({ provider: 'openai', model: 'a' }, fallbacks, attempt, { canFallback: () => false })
    expect(result).toMatchObject({ ok: false, error: 'cota', usedFallback: false })
    expect(attempt).toHaveBeenCalledTimes(1)
  })

  it('fallback igual ao principal não é tentado', async () => {
    const attempt = vi.fn(async () => providerFail('cota'))
    const result = await runWithAiFallback({ provider: 'anthropic', model: 'claude-sonnet' }, fallbacks, attempt)
    expect(attempt).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ ok: false, error: 'cota', usedFallback: false })
  })

  it('sem fallback: a falha original volta sem alteração', async () => {
    const result = await runWithAiFallback(primary, [], async () => providerFail('cota'))
    expect(result).toMatchObject({ ok: false, error: 'cota', usedFallback: false })
  })

  it('o 1º fallback responde', async () => {
    const attempt = vi.fn().mockResolvedValueOnce(providerFail('cota')).mockResolvedValueOnce({ ok: true, value: 'ok 1' })
    const result = await runWithAiFallback(primary, chain, attempt)
    expect(result).toMatchObject({ ok: true, value: 'ok 1', usedFallback: true })
    expect(attempt.mock.calls.map((call) => [call[0].provider, call[1]])).toEqual([['openai', 0], ['anthropic', 1]])
  })

  it('o 1º também falha: o 2º responde', async () => {
    const attempt = vi.fn().mockResolvedValueOnce(providerFail('cota')).mockResolvedValueOnce(providerFail('fora do ar')).mockResolvedValueOnce({ ok: true, value: 'ok 2' })
    const result = await runWithAiFallback(primary, chain, attempt)
    expect(result).toMatchObject({ ok: true, value: 'ok 2', usedFallback: true })
    expect(attempt).toHaveBeenCalledTimes(3)
  })

  it('o 3º responde depois de três falhas, avisando cada troca na ordem', async () => {
    const onSwitch = vi.fn()
    const attempt = vi.fn().mockResolvedValueOnce(providerFail('a')).mockResolvedValueOnce(providerFail('b')).mockResolvedValueOnce(providerFail('c')).mockResolvedValueOnce({ ok: true, value: 'ok 3' })
    const result = await runWithAiFallback(primary, chain, attempt, { onSwitch })
    expect(result).toMatchObject({ ok: true, value: 'ok 3', usedFallback: true })
    expect(onSwitch.mock.calls.map((call) => [call[0].from.provider, call[0].to.provider, call[0].index, call[0].reason])).toEqual([
      ['openai', 'anthropic', 1, 'a'],
      ['anthropic', 'gemini', 2, 'b'],
      ['gemini', 'vercel-gateway', 3, 'c'],
    ])
  })

  it('todos falham: a mensagem cita cada provedor tentado e o motivo, na ordem', async () => {
    const attempt = vi.fn().mockResolvedValueOnce(providerFail('Cota esgotada')).mockResolvedValueOnce(providerFail('Fora do ar')).mockResolvedValueOnce(providerFail('Chave recusada')).mockResolvedValueOnce(providerFail('Sem créditos'))
    const result = await runWithAiFallback(primary, chain, attempt)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toBe(
      'Todos os provedores falharam. OpenAI (principal): Cota esgotada; Anthropic (1º fallback): Fora do ar; Gemini (2º fallback): Chave recusada; Vercel AI Gateway (3º fallback): Sem créditos',
    )
    expect(result.attempts.map((item) => item.index)).toEqual([0, 1, 2, 3])
  })

  it('resposta inválida ou cancelamento no meio da cadeia param as tentativas', async () => {
    const invalid = vi.fn().mockResolvedValueOnce(providerFail('cota')).mockResolvedValueOnce({ ok: false, error: 'JSON inválido', failure: 'invalid' })
    expect(await runWithAiFallback(primary, chain, invalid)).toMatchObject({ ok: false, error: 'JSON inválido', failure: 'invalid', usedFallback: true })
    expect(invalid).toHaveBeenCalledTimes(2)
    const aborted = vi.fn().mockResolvedValueOnce(providerFail('cota')).mockResolvedValueOnce({ ok: false, error: 'cancelado', failure: 'aborted' })
    expect(await runWithAiFallback(primary, chain, aborted)).toMatchObject({ ok: false, failure: 'aborted' })
    expect(aborted).toHaveBeenCalledTimes(2)
  })

  it('canFallback é conferido antes de cada troca', async () => {
    let allowed = true
    const attempt = vi.fn(async () => {
      allowed = false
      return providerFail('cota')
    })
    const result = await runWithAiFallback(primary, chain, attempt, { canFallback: () => allowed })
    expect(attempt).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ ok: false, error: 'cota', usedFallback: false })
  })

  it('item repetido na lista é pulado', async () => {
    const attempt = vi.fn(async () => providerFail('x'))
    await runWithAiFallback(primary, [chain[0]!, chain[0]!, primary], attempt)
    expect(attempt).toHaveBeenCalledTimes(2)
  })

  it('allFailedMessage numera os fallbacks', () => {
    expect(allFailedMessage([{ choice: primary, index: 0, error: 'a' }, { choice: chain[0]!, index: 1, error: 'b' }])).toBe('Todos os provedores falharam. OpenAI (principal): a; Anthropic (1º fallback): b')
  })
})

describe('generateAi com fallback', () => {
  it.each([[401], [429], [500]])('HTTP %i no principal: o fallback responde e o consumo registra as duas tentativas', async (status) => {
    mocks.generateText.mockRejectedValueOnce(apiError(status)).mockResolvedValueOnce({ text: 'ok do fallback', totalUsage: {} })
    const result = await generateAi({ ...base, fallbacks })
    expect(result).toMatchObject({ ok: true, text: 'ok do fallback', usedFallback: true })
    expect(mocks.prepare.mock.calls.map((call) => call[0])).toEqual(['openai', 'anthropic'])
    expect(mocks.usage.mock.calls.map((call) => call[0])).toEqual([
      expect.objectContaining({ provider: 'openai', ok: false, fallback: false, apiKeyId: 'key_aaaaaaaaaaaaaaaaaa' }),
      expect.objectContaining({ provider: 'anthropic', ok: true, fallback: true, apiKeyId: null }),
    ])
  })

  it('provedor não configurado (sem chave em uso) também aciona o fallback', async () => {
    mocks.prepare.mockRejectedValueOnce(new AiProviderError('OpenAI sem chave de API em uso'))
    mocks.generateText.mockResolvedValueOnce({ text: 'ok', totalUsage: {} })
    expect(await generateAi({ ...base, fallbacks })).toMatchObject({ ok: true, usedFallback: true })
  })

  it('sem fallback configurado: a mensagem original é mantida', async () => {
    mocks.generateText.mockRejectedValueOnce(apiError(429))
    const result = await generateAi(base)
    expect(result).toMatchObject({ ok: false, usedFallback: false, failure: 'provider' })
    expect(!result.ok && result.error).toBe('Limite de uso do provedor de IA atingido')
  })

  it('o fallback também falha: a mensagem cita os dois provedores com o motivo de cada um', async () => {
    mocks.generateText.mockRejectedValueOnce(new AiProviderError('Cota esgotada')).mockRejectedValueOnce(new AiProviderError('Fora do ar'))
    const result = await generateAi({ ...base, fallbacks })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toBe('Todos os provedores falharam. OpenAI (principal): Cota esgotada; Anthropic (1º fallback): Fora do ar')
  })

  it('2º fallback responde depois do principal e do 1º; o consumo marca as reservas', async () => {
    mocks.generateText.mockRejectedValueOnce(apiError(500)).mockRejectedValueOnce(apiError(429)).mockResolvedValueOnce({ text: 'ok do 2º', totalUsage: {} })
    const result = await generateAi({ ...base, fallbacks: [fallback, { provider: 'gemini', model: 'gemini-3-flash', variant: null }] })
    expect(result).toMatchObject({ ok: true, text: 'ok do 2º', usedFallback: true })
    expect(mocks.usage.mock.calls.map((call) => [call[0].provider, call[0].fallback, call[0].ok])).toEqual([
      ['openai', false, false],
      ['anthropic', true, false],
      ['gemini', true, true],
    ])
  })

  it('custo informado pelo provedor vai ao registro de consumo (somado das etapas, takeStepCost)', async () => {
    const takeStepCost = vi.fn((metadata: unknown) => ((metadata as { cost?: number } | undefined)?.cost ? { costUsd: (metadata as { cost: number }).cost, billing: null } : null))
    mocks.prepare.mockResolvedValueOnce({ model: {}, apiKeyId: null, takeStepCost, dispose: async () => undefined })
    mocks.generateText.mockResolvedValueOnce({ text: 'ok', totalUsage: {}, steps: [{ providerMetadata: { cost: 0.0040 } }, { providerMetadata: { cost: 0.0002 } }] })
    await generateAi({ ...base, provider: 'vercel-gateway', model: 'openai/gpt-5' })
    expect(mocks.usage.mock.calls[0]![0].costUsd).toBeCloseTo(0.0042, 10)
    expect(mocks.usage.mock.calls[0]![0]).toMatchObject({ provider: 'vercel-gateway', ok: true })
    expect(takeStepCost).toHaveBeenCalledTimes(2)
  })

  it('ZC-63: custo de tabela por etapa (faixa de contexto por etapa), tokens separados e início da chamada', async () => {
    const step = (input: number, output: number, cacheRead = 0) => ({ usage: { inputTokens: input, outputTokens: output, inputTokenDetails: { noCacheTokens: input - cacheRead, cacheReadTokens: cacheRead, cacheWriteTokens: 0 }, outputTokenDetails: { textTokens: output, reasoningTokens: 0 } } })
    // Duas etapas de 800 tokens: cada uma fica na 1ª faixa (somadas, 1.600 cairiam na 2ª).
    mocks.generateText.mockResolvedValueOnce({ text: 'ok', totalUsage: { inputTokens: 1600, outputTokens: 1000 }, steps: [step(800, 500, 200), step(800, 500)] })
    await generateAi(base)
    const record = mocks.usage.mock.calls[0]![0]
    expect(record.listCost).toMatchObject({ usd: 0.0036, source: 'models.dev', estimated: false })
    expect(record.tokenDetails).toEqual({ noCache: 1400, cacheRead: 200, cacheWrite: 0, output: 1000, reasoning: 0 })
    expect(record.startedAt).toBeInstanceOf(Date)
  })

  it('ZC-63: falha sem tokens não recebe custo de tabela', async () => {
    mocks.generateText.mockRejectedValueOnce(apiError(500))
    await generateAi(base)
    const record = mocks.usage.mock.calls[0]![0]
    expect(record).toMatchObject({ ok: false })
    expect(record).not.toHaveProperty('listCost')
  })

  it('ZC-63 (regra de não congelar): o custo do Go é lido ao registrar, e depois do fallback o preço é o do modelo que atendeu', async () => {
    let billing: unknown = null
    mocks.prepare
      .mockResolvedValueOnce({ model: {}, apiKeyId: null, takeStepCost: () => null, dispose: async () => undefined })
      .mockResolvedValueOnce({ model: {}, apiKeyId: 'key_go', takeStepCost: () => billing, dispose: async () => undefined })
    mocks.generateText.mockRejectedValueOnce(apiError(500)).mockImplementationOnce(async () => {
      // O Go informa o custo durante a geração (leitor do corpo): congelar na preparação perderia este valor.
      billing = { costUsd: 0.004, billing: { source: 'go', allowanceUsd: 0.004, listCostUsd: 0.009 } }
      return { text: 'ok', totalUsage: { inputTokens: 10, outputTokens: 2 }, steps: [] }
    })
    await generateAi({ ...base, fallbacks: [{ provider: 'opencode-go', model: 'kimi-k2', variant: null }] })
    const ok = mocks.usage.mock.calls.map((call) => call[0]).find((record) => record.ok)
    expect(ok).toMatchObject({ provider: 'opencode-go', model: 'kimi-k2', costUsd: 0.004, billing: { listCostUsd: 0.009 }, listCost: { usd: 0.009, source: 'opencode-go-response' } })
    expect(mocks.pricers.at(-1)).toEqual({ provider: 'opencode-go', model: 'kimi-k2' })
  })

  it('cancelado por quem chamou: não troca de provedor', async () => {
    const controller = new AbortController()
    mocks.generateText.mockImplementationOnce(async () => {
      controller.abort()
      throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    })
    const result = await generateAi({ ...base, fallbacks, signal: controller.signal })
    expect(result).toMatchObject({ ok: false, failure: 'aborted', usedFallback: false })
    expect(mocks.generateText).toHaveBeenCalledTimes(1)
  })

  it('resposta inválida da AI SDK não aciona o fallback', async () => {
    mocks.generateText.mockRejectedValueOnce(Object.assign(new Error('bad tool'), { name: 'AI_InvalidToolInputError' }))
    const result = await generateAi({ ...base, fallbacks })
    expect(result).toMatchObject({ ok: false, failure: 'invalid' })
    expect(mocks.generateText).toHaveBeenCalledTimes(1)
  })

  it('canFallback falso (efeito já executado) mantém a falha; onFallback avisa antes da troca', async () => {
    mocks.generateText.mockRejectedValue(apiError(500))
    const onFallback = vi.fn()
    expect(await generateAi({ ...base, fallbacks, canFallback: () => false, onFallback })).toMatchObject({ ok: false, usedFallback: false })
    expect(onFallback).not.toHaveBeenCalled()
    mocks.generateText.mockReset()
    mocks.generateText.mockRejectedValueOnce(apiError(500)).mockResolvedValueOnce({ text: 'ok', totalUsage: {} })
    await generateAi({ ...base, fallbacks, onFallback })
    expect(onFallback).toHaveBeenCalledTimes(1)
  })

  it('anexo de imagem vira texto para o fallback que não lê imagem', async () => {
    mocks.generateText.mockRejectedValueOnce(apiError(500)).mockResolvedValueOnce({ text: 'ok', totalUsage: {} })
    const messages = [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'veja' }, { type: 'image' as const, image: new Uint8Array([1]), mediaType: 'image/png' }] }]
    await generateAi({ ...base, prompt: undefined, messages, fallbacks: [{ provider: 'deepseek', model: 'deepseek-chat', variant: null }] })
    expect(mocks.generateText.mock.calls[0]![0].messages[0].content[1].type).toBe('image')
    expect(mocks.generateText.mock.calls[1]![0].messages[0].content[1]).toEqual({ type: 'text', text: UNSUPPORTED_ATTACHMENT_TEXT })
  })

  it('adaptMessagesFor mantém o que o provedor lê', () => {
    const messages = [{ role: 'user' as const, content: [{ type: 'file' as const, data: new Uint8Array([1]), mediaType: 'audio/ogg' }] }]
    expect(adaptMessagesFor(getAiProvider('gemini'), messages)).toEqual(messages)
    expect(adaptMessagesFor(getAiProvider('openai'), messages)[0]!.content).toEqual([{ type: 'text', text: UNSUPPORTED_ATTACHMENT_TEXT }])
  })
})

describe('consumo por chave com o rodízio', () => {
  it('geração: o consumo vai para a chave que respondeu, lida na hora do registro', async () => {
    const { prepared, switchKey } = rotatingPrepared('key_aaaaaaaaaaaaaaaaaa', 'key_bbbbbbbbbbbbbbbbbb')
    mocks.prepare.mockResolvedValueOnce(prepared)
    mocks.generateText.mockImplementationOnce(async () => {
      switchKey()
      return { text: 'ok', totalUsage: {} }
    })
    await generateAi(base)
    expect(mocks.usage.mock.calls[0]![0]).toMatchObject({ ok: true, apiKeyId: 'key_bbbbbbbbbbbbbbbbbb' })
  })

  it('geração: todas as chaves falharam → consumo na última tentada, mensagem em pt-BR e a reserva entre provedores continua', async () => {
    const exhausted = new AiKeysExhaustedError('Todas as chaves em uso do OpenAI falharam: “A” (HTTP 401, chave recusada), “B” (HTTP 429, limite ou cota).', [], 'key_bbbbbbbbbbbbbbbbbb')
    mocks.generateText.mockRejectedValueOnce(exhausted).mockResolvedValueOnce({ text: 'ok', totalUsage: {} })
    const result = await generateAi({ ...base, fallbacks })
    expect(result).toMatchObject({ ok: true, usedFallback: true })
    expect(mocks.usage.mock.calls[0]![0]).toMatchObject({ provider: 'openai', ok: false, apiKeyId: 'key_bbbbbbbbbbbbbbbbbb', error: exhausted.message, fallback: false })
    expect(mocks.usage.mock.calls[1]![0]).toMatchObject({ provider: 'anthropic', ok: true, fallback: true })
  })

  it('transcrição: o consumo vai para a chave que respondeu', async () => {
    const { prepared, switchKey } = rotatingPrepared('key_aaaaaaaaaaaaaaaaaa', 'key_bbbbbbbbbbbbbbbbbb')
    mocks.prepareTranscription.mockResolvedValueOnce(prepared)
    mocks.transcribe.mockImplementationOnce(async () => {
      switchKey()
      return { text: 'olá' }
    })
    await transcribeAi({ provider: 'openai', model: 'whisper-1', audio: new Uint8Array([1]), usage: { feature: 'transcription', companyId: 'c1' } })
    expect(mocks.usage.mock.calls[0]![0]).toMatchObject({ ok: true, apiKeyId: 'key_bbbbbbbbbbbbbbbbbb' })
  })
})

describe('transcribeAi com fallback', () => {
  const request = { provider: 'openai' as const, model: 'whisper-1', audio: new Uint8Array([1]), usage: { feature: 'transcription', companyId: 'c1' } }

  it('principal falha: o fallback transcreve com o próprio modo', async () => {
    mocks.prepareTranscription.mockResolvedValue({ model: {}, providerOptions: {}, apiKeyId: null })
    mocks.transcribe.mockRejectedValueOnce(apiError(503)).mockResolvedValueOnce({ text: ' olá ' })
    const result = await transcribeAi({ ...request, fallbacks: [{ provider: 'gemini', model: 'gemini-3.5-transcribe', mode: 'dedicado' }] })
    expect(result).toMatchObject({ ok: true, text: 'olá' })
    expect(mocks.prepareTranscription.mock.calls.map((call) => call[0])).toEqual(['openai', 'gemini'])
    expect(mocks.usage.mock.calls[1]![0]).toMatchObject({ provider: 'gemini', fallback: true, ok: true })
  })

  it('principal e 1º fallback falham: o 2º (Vercel AI Gateway) transcreve pelo arquivo de áudio', async () => {
    mocks.prepareTranscription.mockResolvedValue({ model: {}, providerOptions: {}, apiKeyId: null })
    mocks.transcribe.mockRejectedValueOnce(apiError(503)).mockRejectedValueOnce(apiError(500))
    mocks.generateText.mockResolvedValueOnce({ text: 'oi', totalUsage: {} })
    const result = await transcribeAi({
      ...request,
      fallbacks: [
        { provider: 'gemini', model: 'gemini-3.5-transcribe', mode: 'dedicado' },
        { provider: 'vercel-gateway', model: 'google/gemini-3-flash', mode: 'arquivo' },
      ],
    })
    expect(result).toMatchObject({ ok: true, text: 'oi' })
    expect(mocks.prepare).toHaveBeenCalledWith('vercel-gateway', 'google/gemini-3-flash', null, expect.anything(), 'c1')
    expect(mocks.generateText.mock.calls[0]![0].messages[0].content[1]).toMatchObject({ type: 'file' })
  })
})
