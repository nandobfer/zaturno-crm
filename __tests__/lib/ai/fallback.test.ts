import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ generateText: vi.fn(), prepare: vi.fn(), usage: vi.fn(), transcribe: vi.fn(), prepareTranscription: vi.fn() }))

vi.mock('ai', () => ({ generateText: mocks.generateText, experimental_transcribe: mocks.transcribe }))
vi.mock('@/lib/ai/provider-clients', () => ({ prepareLanguageModel: mocks.prepare, prepareTranscriptionModel: mocks.prepareTranscription }))
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: mocks.usage }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }))

import { adaptMessagesFor, generateAi, UNSUPPORTED_ATTACHMENT_TEXT } from '@/lib/ai/generate'
import { AiInvalidResponseError, AiProviderError } from '@/lib/ai/errors'
import { classifyAiFailure, runWithAiFallback } from '@/lib/ai/fallback'
import { transcribeAi } from '@/lib/ai/transcribe'
import { getAiProvider } from '@/lib/ai/providers'

const apiError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { name: 'AI_APICallError', statusCode: status })
const base = { provider: 'openai' as const, model: 'gpt-5', instructions: 'x', prompt: 'y', usage: { feature: 'summary', companyId: 'c1' } }
const fallback = { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.prepare.mockImplementation(async (provider: string) => ({ model: { provider }, apiKeyId: provider === 'openai' ? 'key_aaaaaaaaaaaaaaaaaa' : null, dispose: async () => undefined }))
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
  it('canFallback falso mantém a falha do principal', async () => {
    const attempt = vi.fn(async () => ({ ok: false as const, error: 'cota', failure: 'provider' as const }))
    const result = await runWithAiFallback({ provider: 'openai', model: 'a' }, fallback, attempt, { canFallback: () => false })
    expect(result).toMatchObject({ ok: false, error: 'cota', usedFallback: false })
    expect(attempt).toHaveBeenCalledTimes(1)
  })

  it('fallback igual ao principal não é tentado', async () => {
    const attempt = vi.fn(async () => ({ ok: false as const, error: 'cota', failure: 'provider' as const }))
    await runWithAiFallback({ provider: 'anthropic', model: 'claude-sonnet' }, fallback, attempt)
    expect(attempt).toHaveBeenCalledTimes(1)
  })
})

describe('generateAi com fallback', () => {
  it.each([[401], [429], [500]])('HTTP %i no principal: o fallback responde e o consumo registra as duas tentativas', async (status) => {
    mocks.generateText.mockRejectedValueOnce(apiError(status)).mockResolvedValueOnce({ text: 'ok do fallback', totalUsage: {} })
    const result = await generateAi({ ...base, fallback })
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
    expect(await generateAi({ ...base, fallback })).toMatchObject({ ok: true, usedFallback: true })
  })

  it('sem fallback configurado: a mensagem original é mantida', async () => {
    mocks.generateText.mockRejectedValueOnce(apiError(429))
    const result = await generateAi(base)
    expect(result).toMatchObject({ ok: false, usedFallback: false, failure: 'provider' })
    expect(!result.ok && result.error).toBe('Limite de uso do provedor de IA atingido')
  })

  it('o fallback também falha: erro do fallback com o do principal como contexto', async () => {
    mocks.generateText.mockRejectedValueOnce(new AiProviderError('Cota esgotada')).mockRejectedValueOnce(new AiProviderError('Fora do ar'))
    const result = await generateAi({ ...base, fallback })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toBe('Anthropic (reserva) falhou: Fora do ar. O principal (OpenAI) também falhou: Cota esgotada')
  })

  it('cancelado por quem chamou: não troca de provedor', async () => {
    const controller = new AbortController()
    mocks.generateText.mockImplementationOnce(async () => {
      controller.abort()
      throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    })
    const result = await generateAi({ ...base, fallback, signal: controller.signal })
    expect(result).toMatchObject({ ok: false, failure: 'aborted', usedFallback: false })
    expect(mocks.generateText).toHaveBeenCalledTimes(1)
  })

  it('resposta inválida da AI SDK não aciona o fallback', async () => {
    mocks.generateText.mockRejectedValueOnce(Object.assign(new Error('bad tool'), { name: 'AI_InvalidToolInputError' }))
    const result = await generateAi({ ...base, fallback })
    expect(result).toMatchObject({ ok: false, failure: 'invalid' })
    expect(mocks.generateText).toHaveBeenCalledTimes(1)
  })

  it('canFallback falso (efeito já executado) mantém a falha; onFallback avisa antes da troca', async () => {
    mocks.generateText.mockRejectedValue(apiError(500))
    const onFallback = vi.fn()
    expect(await generateAi({ ...base, fallback, canFallback: () => false, onFallback })).toMatchObject({ ok: false, usedFallback: false })
    expect(onFallback).not.toHaveBeenCalled()
    mocks.generateText.mockReset()
    mocks.generateText.mockRejectedValueOnce(apiError(500)).mockResolvedValueOnce({ text: 'ok', totalUsage: {} })
    await generateAi({ ...base, fallback, onFallback })
    expect(onFallback).toHaveBeenCalledTimes(1)
  })

  it('anexo de imagem vira texto para o fallback que não lê imagem', async () => {
    mocks.generateText.mockRejectedValueOnce(apiError(500)).mockResolvedValueOnce({ text: 'ok', totalUsage: {} })
    const messages = [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'veja' }, { type: 'image' as const, image: new Uint8Array([1]), mediaType: 'image/png' }] }]
    await generateAi({ ...base, prompt: undefined, messages, fallback: { provider: 'deepseek', model: 'deepseek-chat', variant: null } })
    expect(mocks.generateText.mock.calls[0]![0].messages[0].content[1].type).toBe('image')
    expect(mocks.generateText.mock.calls[1]![0].messages[0].content[1]).toEqual({ type: 'text', text: UNSUPPORTED_ATTACHMENT_TEXT })
  })

  it('adaptMessagesFor mantém o que o provedor lê', () => {
    const messages = [{ role: 'user' as const, content: [{ type: 'file' as const, data: new Uint8Array([1]), mediaType: 'audio/ogg' }] }]
    expect(adaptMessagesFor(getAiProvider('gemini'), messages)).toEqual(messages)
    expect(adaptMessagesFor(getAiProvider('openai'), messages)[0]!.content).toEqual([{ type: 'text', text: UNSUPPORTED_ATTACHMENT_TEXT }])
  })
})

describe('transcribeAi com fallback', () => {
  const request = { provider: 'openai' as const, model: 'whisper-1', audio: new Uint8Array([1]), usage: { feature: 'transcription', companyId: 'c1' } }

  it('principal falha: o fallback transcreve com o próprio modo', async () => {
    mocks.prepareTranscription.mockResolvedValue({ model: {}, providerOptions: {}, apiKeyId: null })
    mocks.transcribe.mockRejectedValueOnce(apiError(503)).mockResolvedValueOnce({ text: ' olá ' })
    const result = await transcribeAi({ ...request, fallback: { provider: 'gemini', model: 'gemini-3.5-transcribe', mode: 'dedicado' } })
    expect(result).toMatchObject({ ok: true, text: 'olá' })
    expect(mocks.prepareTranscription.mock.calls.map((call) => call[0])).toEqual(['openai', 'gemini'])
    expect(mocks.usage.mock.calls[1]![0]).toMatchObject({ provider: 'gemini', fallback: true, ok: true })
  })
})
