import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ transcribe: vi.fn(), prepare: vi.fn(), usage: vi.fn(), generate: vi.fn() }))

vi.mock('ai', () => ({ experimental_transcribe: mocks.transcribe }))
vi.mock('@/lib/ai/provider-clients', () => ({ prepareTranscriptionModel: mocks.prepare }))
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: mocks.usage }))
vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn() }) }))

import { cleanTranscript, TRANSCRIPTION_FILE_INSTRUCTIONS, transcribeAi } from '@/lib/ai/transcribe'
import { AI_TRANSCRIPTION_MODELS, getAiProvider, transcriptionModesOf } from '@/lib/ai/providers'
import { DEFAULT_TRANSCRIPTION_FEATURE, transcriptionFeatureSchema } from '@/features/ai/schemas'

const request = { provider: 'openai' as const, model: 'gpt-4o-mini-transcribe', audio: new Uint8Array([1, 2]), usage: { feature: 'transcription', companyId: 'c1' } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.prepare.mockResolvedValue({ model: { id: 'model' }, providerOptions: { openai: { language: 'pt' } } })
})

describe('transcribeAi', () => {
  it('transcreve em português e registra o consumo sem o conteúdo', async () => {
    mocks.transcribe.mockResolvedValue({ text: '  Quero dois pneus  ' })
    const result = await transcribeAi(request)
    expect(result).toMatchObject({ ok: true, text: 'Quero dois pneus' })
    expect(mocks.prepare).toHaveBeenCalledWith('openai', 'gpt-4o-mini-transcribe', 'pt-BR')
    expect(mocks.transcribe).toHaveBeenCalledWith(expect.objectContaining({ audio: request.audio, maxRetries: 0, providerOptions: { openai: { language: 'pt' } } }))
    const usage = mocks.usage.mock.calls[0]![0]
    expect(usage).toMatchObject({ feature: 'transcription', companyId: 'c1', provider: 'openai', ok: true })
    expect(JSON.stringify(usage)).not.toContain('pneus')
  })

  it('ZC-63: transcrição dedicada fica sem custo de tabela, com o motivo (entra nos totais parciais, nunca zero)', async () => {
    mocks.transcribe.mockResolvedValue({ text: 'Oi' })
    await transcribeAi(request)
    expect(mocks.usage.mock.calls[0]![0]).toMatchObject({ listCost: { usd: null, missingReason: 'Sem tabela de preço de transcrição para este modelo' }, startedAt: expect.any(Date) })
    mocks.transcribe.mockRejectedValue(new Error('boom'))
    await transcribeAi(request)
    expect(mocks.usage.mock.calls[1]![0]).not.toHaveProperty('listCost')
  })

  it('falha do provedor vira { ok: false } com mensagem, sem lançar', async () => {
    mocks.transcribe.mockRejectedValue(new Error('boom'))
    const result = await transcribeAi(request)
    expect(result.ok).toBe(false)
    expect(mocks.usage).toHaveBeenCalledWith(expect.objectContaining({ ok: false }))
  })

  it('provedor que não transcreve é recusado sem chamar a API', async () => {
    const result = await transcribeAi({ ...request, provider: 'anthropic' })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toContain('não transcreve áudio')
    expect(mocks.transcribe).not.toHaveBeenCalled()
  })
})

describe('transcribeAi no modo arquivo (modelo comum que ouve áudio)', () => {
  const fileRequest = { ...request, provider: 'gemini' as const, model: 'gemini-3-flash', mode: 'arquivo' as const, mimeType: 'audio/ogg; codecs=opus', timeoutMs: 45_000 }

  it('manda o áudio como arquivo ao generateAi, com temperatura 0, o tempo-limite e o consumo da transcrição', async () => {
    mocks.generate.mockResolvedValue({ ok: true, text: '  Transcrição: "Quero dois pneus aro 22"  ', durationMs: 700 })
    const result = await transcribeAi(fileRequest)
    expect(result).toEqual({ ok: true, text: 'Quero dois pneus aro 22', durationMs: 700 })
    const call = mocks.generate.mock.calls[0]![0]
    expect(call).toMatchObject({ provider: 'gemini', model: 'gemini-3-flash', temperature: 0, variant: null, timeoutMs: 45_000, maxRetries: 0, instructions: TRANSCRIPTION_FILE_INSTRUCTIONS, usage: { feature: 'transcription', companyId: 'c1' } })
    expect(call.messages[0].content[1]).toEqual({ type: 'file', data: fileRequest.audio, mediaType: 'audio/ogg; codecs=opus' })
    expect(mocks.transcribe).not.toHaveBeenCalled()
    // O consumo é registrado pelo generateAi (sem registro em dobro).
    expect(mocks.usage).not.toHaveBeenCalled()
  })

  it('sem o tipo do arquivo, usa audio/ogg (voz do WhatsApp)', async () => {
    mocks.generate.mockResolvedValue({ ok: true, text: 'Oi', durationMs: 1 })
    await transcribeAi({ ...fileRequest, mimeType: null })
    expect(mocks.generate.mock.calls[0]![0].messages[0].content[1].mediaType).toBe('audio/ogg')
  })

  it('falha do modelo vira { ok: false } sem lançar', async () => {
    mocks.generate.mockResolvedValue({ ok: false, error: 'O provedor demorou demais', durationMs: 45_000 })
    expect(await transcribeAi(fileRequest)).toEqual({ ok: false, error: 'O provedor demorou demais', durationMs: 45_000 })
  })

  it('OpenAI não ouve áudio: recusa sem chamar o modelo', async () => {
    const result = await transcribeAi({ ...fileRequest, provider: 'openai' })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toContain('não ouve áudio')
    expect(mocks.generate).not.toHaveBeenCalled()
  })

  it('limpa o que o modelo acrescenta, sem mexer no texto', () => {
    expect(cleanTranscript('Aqui está a transcrição: Bom dia')).toBe('Bom dia')
    expect(cleanTranscript('“Tem pneu?”')).toBe('Tem pneu?')
    expect(cleanTranscript('Ele disse "sim" ontem')).toBe('Ele disse "sim" ontem')
    expect(cleanTranscript('   ')).toBe('')
  })
})

describe('uso "Transcrição de áudio"', () => {
  it('só OpenAI e Gemini transcrevem, com modelos de transcrição conhecidos', () => {
    expect(getAiProvider('openai').supportsTranscription).toBe(true)
    expect(getAiProvider('gemini').supportsTranscription).toBe(true)
    expect(getAiProvider('deepseek').supportsTranscription).toBe(false)
    expect(AI_TRANSCRIPTION_MODELS.openai.map((model) => model.id)).toContain('whisper-1')
  })

  it('nasce desligado; ligado exige provedor que transcreva e modelo', () => {
    expect(DEFAULT_TRANSCRIPTION_FEATURE.enabled).toBe(false)
    expect(transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, enabled: true, provider: 'openai', model: null }).success).toBe(false)
    expect(transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, enabled: true, provider: 'anthropic', model: 'x' }).success).toBe(false)
    expect(transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, enabled: true, provider: 'gemini', model: 'gemini-3.5-transcribe' }).success).toBe(true)
  })

  it('modo vem do grupo: padrão dedicado; dedicado exige modelo do catálogo; arquivo exige provedor que ouve áudio', () => {
    expect(DEFAULT_TRANSCRIPTION_FEATURE.modo).toBe('dedicado')
    expect(transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, enabled: true, provider: 'gemini', model: 'gemini-3-flash', modo: 'dedicado' }).success).toBe(false)
    expect(transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, enabled: true, provider: 'gemini', model: 'gemini-3-flash', modo: 'arquivo' }).success).toBe(true)
    const openai = transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, enabled: true, provider: 'openai', model: 'gpt-4o', modo: 'arquivo' })
    expect(openai.success).toBe(false)
    expect(!openai.success && openai.error.issues[0]?.message).toContain('não ouve áudio')
  })

  it('modos por provedor: Gemini os dois, OpenAI só o dedicado, DeepSeek nenhum', () => {
    expect(transcriptionModesOf(getAiProvider('gemini'))).toEqual(['dedicado', 'arquivo'])
    expect(transcriptionModesOf(getAiProvider('openai'))).toEqual(['dedicado'])
    expect(transcriptionModesOf(getAiProvider('deepseek'))).toEqual([])
  })

  it('tempo-limite entre 10 e 120 s', () => {
    expect(transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, timeoutSeconds: 5 }).success).toBe(false)
    expect(transcriptionFeatureSchema.safeParse({ ...DEFAULT_TRANSCRIPTION_FEATURE, timeoutSeconds: 121 }).success).toBe(false)
  })
})
