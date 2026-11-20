import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  doc: null as null | { settings: Record<string, unknown>; updatedAt: Date },
  /** Documento por uso (quando o teste precisa de dois usos diferentes). */
  docs: {} as Record<string, { settings: Record<string, unknown>; updatedAt: Date }>,
  jevConfigured: false,
  updateOne: vi.fn(async () => ({})),
  recordAudit: vi.fn(async () => undefined),
  publish: vi.fn(async () => undefined),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ integrationChannel: (id: string) => `private-integration-${id}`, publishToChannels: mocks.publish }))
vi.mock('@/lib/ai/catalog', () => ({ isAiProviderConfigured: vi.fn(async (id: string) => (id === 'jev' ? mocks.jevConfigured : true)) }))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({ AiFeatureSettings: { findOne: (query: { feature: string }) => ({ lean: async () => mocks.docs[query.feature] ?? mocks.doc }), updateOne: mocks.updateOne } }))

import { DomainError } from '@/lib/auth/company-route'
import { DEFAULT_KNOWLEDGE_READING_FEATURE, DEFAULT_SALES_AGENT_FEATURE, DEFAULT_SUMMARY_FEATURE, knowledgeReadingFeatureSchema, salesAgentFeatureSchema, summaryFeatureSchema } from '@/features/ai/schemas'
import { availabilityOf, clearAiFeatureCache, getAiFeature, loadAiFeature, saveAiFeature } from '@/features/ai/server/settings'

const actor = { userId: 'u1' }
const withJev = { ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: 'jev-latest' } }

beforeEach(() => {
  clearAiFeatureCache()
  mocks.doc = null
  mocks.docs = {}
  mocks.jevConfigured = false
  mocks.updateOne.mockClear()
})

describe('decisões com o JEV na configuração do Agente Vendedor', () => {
  it('configuração salva antes do JEV carrega com as decisões desligadas', async () => {
    const { jev: _jev, ...legacy } = DEFAULT_SALES_AGENT_FEATURE
    mocks.doc = { settings: legacy, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('sales-agent')
    expect(isDefault).toBe(false)
    expect(settings.jev).toEqual({ enabled: false, model: null, fallback: null })
  })

  it('ligar sem o JEV configurado responde 409 e não grava', async () => {
    const error = await saveAiFeature('sales-agent', withJev, actor).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DomainError)
    expect((error as DomainError).status).toBe(409)
    expect((error as DomainError).code).toBe('JEV_NOT_CONFIGURED')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('com o JEV configurado, liga e grava', async () => {
    mocks.jevConfigured = true
    await saveAiFeature('sales-agent', withJev, actor)
        expect(mocks.updateOne).toHaveBeenCalledWith({ feature: 'sales-agent' }, expect.objectContaining({ $set: expect.objectContaining({ settings: expect.objectContaining({ jev: { enabled: true, model: 'jev-latest', fallback: null } }) }) }), { upsert: true })
  })
})

describe('fallback de provedor/modelo dos usos de IA', () => {
  const legacySummary = { enabled: true, provider: 'openai', model: 'gpt-5', variant: null, temperature: 0.4, maxOutputTokens: null, instructions: 'Instruções próprias', maxLength: 120 }

  it('configuração salva antes do fallback carrega como está, sem fallback (não volta ao padrão)', async () => {
    mocks.doc = { settings: legacySummary, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('summary')
    expect(isDefault).toBe(false)
    expect(settings).toMatchObject({ instructions: 'Instruções próprias', temperature: 0.4, fallback: null })
  })

  it('Decisões com o JEV salvas antes do fallback mantêm o modelo escolhido', async () => {
    mocks.doc = { settings: { ...DEFAULT_SALES_AGENT_FEATURE, fallback: undefined, jev: { enabled: true, model: 'jev-latest' } }, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('sales-agent')
    expect(isDefault).toBe(false)
    expect(settings.jev).toEqual({ enabled: true, model: 'jev-latest', fallback: null })
  })

  it('fallback ligado exige provedor e modelo e não pode repetir o principal', () => {
    const base = { ...DEFAULT_SUMMARY_FEATURE, enabled: true, provider: 'openai' as const, model: 'gpt-5' }
    const empty = summaryFeatureSchema.safeParse({ ...base, fallback: { provider: null, model: null, variant: null } })
    expect(!empty.success && empty.error.issues.map((issue) => issue.path.join('.'))).toEqual(['fallback.provider', 'fallback.model'])
    const same = summaryFeatureSchema.safeParse({ ...base, fallback: { provider: 'openai', model: 'gpt-5', variant: null } })
    expect(!same.success && same.error.issues[0]?.message).toBe('Igual ao provedor e modelo principais')
    expect(summaryFeatureSchema.safeParse({ ...base, fallback: { provider: 'anthropic', model: 'claude-sonnet', variant: null } }).success).toBe(true)
  })

  it('o fallback do Agente Vendedor precisa executar as ferramentas do CRM e não aceita o JEV', () => {
    const base = { ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'openai' as const, model: 'gpt-5' }
    expect(salesAgentFeatureSchema.safeParse({ ...base, fallback: { provider: 'jev', model: 'jev-latest', variant: null } }).success).toBe(false)
    expect(salesAgentFeatureSchema.safeParse({ ...base, fallback: { provider: 'opencode-go', model: 'kimi-k2', variant: null } }).success).toBe(true)
  })

  it('principal indisponível com fallback utilizável: o uso fica disponível e o motivo do principal continua informado', async () => {
    const result = await availabilityOf('transcription', { enabled: true, provider: 'anthropic', model: 'x', fallback: { provider: 'openai', model: 'whisper-1', modo: 'dedicado' } })
    expect(result.available).toBe(true)
    expect(result.reason).toContain('usando o provedor de reserva')
    const both = await availabilityOf('transcription', { enabled: true, provider: 'anthropic', model: 'x', fallback: { provider: 'anthropic', model: 'y' } })
    expect(both.available).toBe(false)
  })
})

describe('uso "Transcrição de áudio"', () => {
  it('sem configuração salva, nasce desligado e indisponível', async () => {
    const dto = await getAiFeature('transcription')
    expect(dto.isDefault).toBe(true)
    expect(dto.availability.available).toBe(false)
  })

  it('configuração salva antes dos modos carrega como "dedicado"', async () => {
    mocks.doc = { settings: { enabled: true, provider: 'openai', model: 'whisper-1', timeoutSeconds: 60 }, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('transcription')
    expect(isDefault).toBe(false)
    expect(settings.modo).toBe('dedicado')
  })

  it('disponibilidade por modo: Gemini nos dois; OpenAI só no dedicado', async () => {
    expect((await availabilityOf('transcription', { enabled: true, provider: 'gemini', model: 'gemini-3.5-transcribe', modo: 'dedicado' })).available).toBe(true)
    expect((await availabilityOf('transcription', { enabled: true, provider: 'gemini', model: 'gemini-3-flash', modo: 'arquivo' })).available).toBe(true)
    const openai = await availabilityOf('transcription', { enabled: true, provider: 'openai', model: 'gpt-4o', modo: 'arquivo' })
    expect(openai.available).toBe(false)
    expect(openai.reason).toContain('não ouve áudio')
  })

  it('ligado com OpenAI configurado fica disponível; provedor que não transcreve não', async () => {
    expect(await availabilityOf('transcription', { enabled: true, provider: 'openai', model: 'whisper-1' })).toEqual({ available: true, reason: null })
    const blocked = await availabilityOf('transcription', { enabled: true, provider: 'anthropic', model: 'x' })
    expect(blocked.available).toBe(false)
    expect(blocked.reason).toContain('não transcreve áudio')
  })

  it('grava auditado e avisa a tela em tempo real', async () => {
    await saveAiFeature('transcription', { enabled: true, provider: 'gemini', model: 'gemini-3.5-transcribe', modo: 'dedicado', timeoutSeconds: 60 }, actor)
    expect(mocks.updateOne).toHaveBeenCalledWith({ feature: 'transcription' }, expect.anything(), { upsert: true })
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-ai'], 'ai-feature-updated', { feature: 'transcription' })
  })
})

describe('uso "Leitura de documentos"', () => {
  const agent = (provider: string) => ({ settings: { ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider, model: 'modelo-x', variant: 'high' }, updatedAt: new Date() })

  it('sem configuração própria, segue o provedor e o modelo do Agente Vendedor quando ele lê arquivos', async () => {
    mocks.docs['sales-agent'] = agent('gemini')
    const dto = await getAiFeature('knowledge-reading')
    expect(dto.isDefault).toBe(true)
    expect(dto.settings).toMatchObject({ enabled: true, provider: 'gemini', model: 'modelo-x', variant: 'high' })
    expect(dto.availability.available).toBe(true)
  })

  it('agente num provedor que não lê PDF: nasce desligado, sem provedor', async () => {
    mocks.docs['sales-agent'] = agent('deepseek')
    const { settings } = await loadAiFeature('knowledge-reading')
    expect(settings).toEqual(DEFAULT_KNOWLEDGE_READING_FEATURE)
  })

  it('o schema recusa provedor (e reserva) que não lê PDF nem imagem', () => {
    const base = { ...DEFAULT_KNOWLEDGE_READING_FEATURE, enabled: true, provider: 'deepseek' as const, model: 'deepseek-chat' }
    const result = knowledgeReadingFeatureSchema.safeParse(base)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('não lê PDF nem imagem')
    const fallback = knowledgeReadingFeatureSchema.safeParse({ ...base, provider: 'openai', model: 'gpt-5', fallback: { provider: 'opencode-go', model: 'm', variant: null } })
    expect(fallback.success).toBe(false)
  })

  it('disponibilidade recusa provedor sem leitura de arquivo', async () => {
    const blocked = await availabilityOf('knowledge-reading', { enabled: true, provider: 'deepseek', model: 'x' })
    expect(blocked).toEqual({ available: false, reason: 'DeepSeek não lê PDF nem imagem: escolha outro provedor' })
  })
})
