import { beforeEach, describe, expect, it, vi } from 'vitest'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const CONVERSATION = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const MESSAGE = 'cccccccccccccccccccccccc'

const mocks = vi.hoisted(() => ({
  findOneAndUpdate: vi.fn(),
  findOne: vi.fn(),
  conversationUpdate: vi.fn(),
  publish: vi.fn(),
  publishConversation: vi.fn(),
  download: vi.fn(),
  buffer: vi.fn(),
  transcribe: vi.fn(),
  audit: vi.fn(),
  runAfter: vi.fn(),
  scoped: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: { findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.findOneAndUpdate(...a)), findOne: (...a: unknown[]) => chain(() => mocks.findOne(...a)) },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { updateOne: mocks.conversationUpdate, findById: () => chain(() => ({ _id: CONVERSATION, companyId: COMPANY })) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: mocks.runAfter }))
vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: mocks.buffer }))
vi.mock('@/lib/ai/transcribe', () => ({ transcribeAi: mocks.transcribe }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: vi.fn(), availabilityOf: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: mocks.publish, publishConversationUpdated: mocks.publishConversation }))
vi.mock('@/features/conversations/services/message-media-service', () => ({ downloadInboundMedia: mocks.download }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: mocks.scoped }))

import { DomainError } from '@/lib/auth/company-route'
import { requestMessageTranscription, setTranscriptionLoader, transcribeInboundAudio } from '@/features/conversations/services/transcription-service'

const SETTINGS = { enabled: true, provider: 'openai' as const, model: 'gpt-4o-mini-transcribe', modo: 'dedicado' as const, timeoutSeconds: 60 }
const audio = (over: Record<string, unknown> = {}, transcricao: Record<string, unknown> | null = { status: 'pendente', tentativas: 0, origem: 'automatica' }) => ({
  _id: MESSAGE,
  companyId: COMPANY,
  conversationId: CONVERSATION,
  direcao: 'entrada',
  autor: 'cliente',
  tipo: 'media',
  enviadaEm: new Date('2026-10-20T12:00:00Z'),
  conteudo: { midia: { mediaType: 'audio', voz: true, status: 'disponivel', storageKey: 'companies/a/k.ogg', ...(transcricao ? { transcricao } : {}) } },
  ...over,
})
/** O que foi gravado em `conteudo.midia.transcricao`, na ordem. */
const saved = () => mocks.findOneAndUpdate.mock.calls.map((call) => (call[1] as { $set: Record<string, unknown> }).$set)
const ctx = { companyId: COMPANY, auth: { userId: 'u1', authId: 'ck1' } } as never

beforeEach(() => {
  vi.clearAllMocks()
  setTranscriptionLoader(async () => ({ available: true, settings: SETTINGS }))
  mocks.findOneAndUpdate.mockImplementation((filter: unknown, update: { $set: Record<string, unknown> }) => {
    const transcricao = update.$set['conteudo.midia.transcricao']
    return audio({}, transcricao as Record<string, unknown>)
  })
  mocks.buffer.mockResolvedValue(Buffer.from('ogg'))
  mocks.conversationUpdate.mockResolvedValue({ modifiedCount: 1 })
  mocks.scoped.mockResolvedValue({ _id: CONVERSATION, companyId: COMPANY })
})

describe('transcrição automática do áudio recebido', () => {
  it('caminho feliz: processando → pronta, com busca, tempo real e a prévia da conversa', async () => {
    mocks.transcribe.mockResolvedValue({ ok: true, text: 'Quero dois pneus aro 22', durationMs: 900 })
    const result = await transcribeInboundAudio(audio() as never)
    const sets = saved()
    expect(sets[0]!['conteudo.midia.transcricao']).toMatchObject({ status: 'processando', origem: 'automatica' })
    expect(sets[1]).toMatchObject({ 'conteudo.midia.transcricao': { status: 'pronta', texto: 'Quero dois pneus aro 22', tentativas: 1 }, transcricaoBusca: 'quero dois pneus aro 22' })
    expect(result.conteudo.midia?.transcricao?.status).toBe('pronta')
    expect(mocks.transcribe).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai', language: 'pt-BR', timeoutMs: 60_000, usage: { feature: 'transcription', companyId: COMPANY } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.anything(), 'message-updated', { messageId: MESSAGE, transcricao: 'pronta' })
    // A prévia só muda se este áudio ainda for a última mensagem da conversa.
    expect(mocks.conversationUpdate).toHaveBeenCalledWith(expect.objectContaining({ ultimaMensagemEm: new Date('2026-10-20T12:00:00Z') }), { $set: { ultimaMensagemPrevia: 'Quero dois pneus aro 22' } })
    expect(mocks.publishConversation).toHaveBeenCalled()
  })

  it('a lista de reservas salva chega à transcrição, cada item com o próprio modo; sem ela, lista vazia', async () => {
    mocks.transcribe.mockResolvedValue({ ok: true, text: 'Oi', durationMs: 10 })
    setTranscriptionLoader(async () => ({
      available: true,
      settings: {
        ...SETTINGS,
        fallbacks: [
          { provider: 'gemini' as const, model: 'gemini-3-flash', modo: 'arquivo' as const },
          { provider: 'vercel-gateway' as const, model: 'google/gemini-3-flash', modo: 'arquivo' as const },
        ],
      },
    }))
    await transcribeInboundAudio(audio() as never)
    expect(mocks.transcribe).toHaveBeenLastCalledWith(
      expect.objectContaining({
        provider: 'openai',
        fallbacks: [
          { provider: 'gemini', model: 'gemini-3-flash', mode: 'arquivo' },
          { provider: 'vercel-gateway', model: 'google/gemini-3-flash', mode: 'arquivo' },
        ],
      }),
    )
    setTranscriptionLoader(async () => ({ available: true, settings: { ...SETTINGS, fallbacks: [] } }))
    await transcribeInboundAudio(audio() as never)
    expect(mocks.transcribe).toHaveBeenLastCalledWith(expect.objectContaining({ fallbacks: [] }))
  })

  it('modo e tipo do arquivo chegam à transcrição (modelo comum que ouve áudio)', async () => {
    setTranscriptionLoader(async () => ({ available: true, settings: { ...SETTINGS, provider: 'gemini' as const, model: 'gemini-3-flash', modo: 'arquivo' as const } }))
    mocks.findOneAndUpdate.mockImplementation((_filter: unknown, update: { $set: Record<string, unknown> }) => {
      const message = audio({}, update.$set['conteudo.midia.transcricao'] as Record<string, unknown>)
      message.conteudo.midia = { ...message.conteudo.midia, mimeType: 'audio/ogg; codecs=opus' } as never
      return message
    })
    mocks.transcribe.mockResolvedValue({ ok: true, text: 'Oi', durationMs: 1 })
    await transcribeInboundAudio(audio() as never)
    expect(mocks.transcribe).toHaveBeenCalledWith(expect.objectContaining({ provider: 'gemini', model: 'gemini-3-flash', mode: 'arquivo', mimeType: 'audio/ogg; codecs=opus' }))
  })

  it('a primeira falha ganha uma nova tentativa', async () => {
    mocks.transcribe.mockResolvedValueOnce({ ok: false, error: 'timeout', durationMs: 1 }).mockResolvedValueOnce({ ok: true, text: 'Oi', durationMs: 1 })
    await transcribeInboundAudio(audio() as never)
    expect(mocks.transcribe).toHaveBeenCalledTimes(2)
    expect(saved().at(-1)!['conteudo.midia.transcricao']).toMatchObject({ status: 'pronta', tentativas: 2 })
  })

  it('duas falhas: fica "falha" (o balão oferece "Tentar de novo")', async () => {
    mocks.transcribe.mockResolvedValue({ ok: false, error: 'O provedor recusou', durationMs: 1 })
    await transcribeInboundAudio(audio() as never)
    expect(mocks.transcribe).toHaveBeenCalledTimes(2)
    expect(saved().at(-1)!['conteudo.midia.transcricao']).toMatchObject({ status: 'falha', tentativas: 2, erro: 'O provedor recusou' })
    expect(mocks.conversationUpdate).not.toHaveBeenCalled()
  })

  it('áudio enviado pela equipe nunca é transcrito', async () => {
    await transcribeInboundAudio(audio({ direcao: 'saida', autor: 'usuario' }) as never)
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.transcribe).not.toHaveBeenCalled()
  })

  it('outra execução já pegou o áudio: não transcreve de novo', async () => {
    mocks.findOneAndUpdate.mockReturnValueOnce(null)
    mocks.findOne.mockReturnValue(audio({}, { status: 'processando', tentativas: 0, origem: 'automatica', iniciadaEm: new Date() }))
    const result = await transcribeInboundAudio(audio() as never)
    expect(mocks.transcribe).not.toHaveBeenCalled()
    expect(result.conteudo.midia?.transcricao?.status).toBe('processando')
  })

  it('arquivo ainda não baixado: baixa antes; indisponível vira falha', async () => {
    mocks.download.mockImplementation(async (message: Record<string, unknown>) => ({ ...message, conteudo: { midia: { mediaType: 'audio', status: 'expirada' } } }))
    mocks.findOneAndUpdate.mockImplementationOnce(() => audio({ conteudo: { midia: { mediaType: 'audio', status: 'pendente', transcricao: { status: 'processando' } } } }))
    await transcribeInboundAudio(audio() as never)
    expect(mocks.download).toHaveBeenCalled()
    expect(mocks.transcribe).not.toHaveBeenCalled()
    expect(saved().at(-1)!['conteudo.midia.transcricao']).toMatchObject({ status: 'falha' })
  })

  it('transcrição desligada depois da chegada: o balão sai de "Transcrevendo…"', async () => {
    setTranscriptionLoader(async () => ({ available: false, settings: { ...SETTINGS, enabled: false } }))
    await transcribeInboundAudio(audio() as never)
    expect(mocks.transcribe).not.toHaveBeenCalled()
    expect(saved()[0]!['conteudo.midia.transcricao']).toMatchObject({ status: 'falha' })
  })
})

describe('"Transcrever" e "Tentar de novo" no balão', () => {
  it('áudio antigo: marca pendente, audita e transcreve depois da resposta', async () => {
    mocks.findOne.mockReturnValue(audio({}, null))
    expect(await requestMessageTranscription(ctx, CONVERSATION, MESSAGE)).toEqual({ status: 'pendente' })
    expect(saved()[0]!['conteudo.midia.transcricao']).toMatchObject({ status: 'pendente', origem: 'manual' })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, entidade: 'TranscricaoAudio', entidadeId: MESSAGE, acao: 'EXECUTAR' }))
    expect(mocks.runAfter).toHaveBeenCalledWith('message-transcription', expect.any(Function))
  })

  it('já transcrito: não refaz', async () => {
    mocks.findOne.mockReturnValue(audio({}, { status: 'pronta', texto: 'Oi', tentativas: 1, origem: 'automatica' }))
    expect(await requestMessageTranscription(ctx, CONVERSATION, MESSAGE)).toEqual({ status: 'pronta' })
    expect(mocks.runAfter).not.toHaveBeenCalled()
  })

  it('mensagem que não é áudio recebido: 422', async () => {
    mocks.findOne.mockReturnValue(audio({ direcao: 'saida' }, null))
    await expect(requestMessageTranscription(ctx, CONVERSATION, MESSAGE)).rejects.toMatchObject({ status: 422, code: 'NOT_TRANSCRIBABLE' })
  })

  it('conversa fora da empresa ou do escopo: 404 (sem revelar a mensagem)', async () => {
    mocks.scoped.mockRejectedValue(new DomainError(404, 'Conversa não encontrada'))
    await expect(requestMessageTranscription(ctx, CONVERSATION, MESSAGE)).rejects.toMatchObject({ status: 404 })
    expect(mocks.findOne).not.toHaveBeenCalled()
  })

  it('sem transcrição configurada: 409 com orientação', async () => {
    setTranscriptionLoader(async () => ({ available: false, settings: SETTINGS }))
    mocks.findOne.mockReturnValue(audio({}, { status: 'falha', tentativas: 2, origem: 'automatica' }))
    await expect(requestMessageTranscription(ctx, CONVERSATION, MESSAGE)).rejects.toMatchObject({ status: 409, code: 'TRANSCRIPTION_UNAVAILABLE' })
  })
})
