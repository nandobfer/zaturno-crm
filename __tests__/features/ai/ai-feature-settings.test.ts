import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  doc: null as null | { settings: Record<string, unknown>; updatedAt: Date },
  /** Documento por uso (quando o teste precisa de dois usos diferentes). */
  docs: {} as Record<string, { settings: Record<string, unknown>; updatedAt: Date }>,
  jevConfigured: false,
  updateOne: vi.fn(async () => ({})),
  recordAudit: vi.fn(async () => undefined),
  publish: vi.fn(async () => undefined),
  trigger: vi.fn(async () => undefined),
  exaConfigured: false,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ integrationChannel: (id: string) => `private-integration-${id}`, publishToChannels: mocks.publish }))
// ZC-75: o aviso da gravação sai pelo evento de app do módulo /ia (runtime da central → Pusher, nos canais das duas integrações de IA).
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: mocks.trigger }, isPusherServerConfigured: () => true }))
vi.mock('@/lib/ai/catalog', () => ({ isAiProviderConfigured: vi.fn(async (id: string) => (id === 'jev' ? mocks.jevConfigured : true)) }))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({ AiFeatureSettings: { findOne: (query: { feature: string }) => ({ lean: async () => mocks.docs[query.feature] ?? mocks.doc }), updateOne: mocks.updateOne } }))
// O catálogo do assistente carrega todo o MCP no import dinâmico; aqui o foco é o evento de aparência (o
// catálogo tem cobertura própria). Sem este mock o teste passa dos 5 s em runner de CI carregado.
vi.mock('@/features/assistant/server/tool-catalog', () => ({ assertKnownAssistantTools: vi.fn() }))
// ZC-85: a prontidão dos motores é a real (`@/lib/web-search/readiness`); só a chave do Exa.ai vem do mock.
vi.mock('@/lib/integrations/config', async (importOriginal) => ({ ...(await importOriginal<object>()), getIntegration: vi.fn(async () => ({ values: mocks.exaConfigured ? { apiKey: 'exa-key' } : {} })) }))

import { DomainError } from '@/lib/auth/company-route'
import { DEFAULT_ASSISTANT_AVATAR } from '@/features/assistant/avatar'
import { DEFAULT_GARIMPEIRO_FEATURE, garimpeiroFeatureSchema, DEFAULT_ASSISTANT_FEATURE, DEFAULT_KNOWLEDGE_READING_FEATURE, DEFAULT_SALES_AGENT_FEATURE, DEFAULT_SUMMARY_FEATURE, knowledgeReadingFeatureSchema, salesAgentFeatureSchema, summaryFeatureSchema, transcriptionFeatureSchema } from '@/features/ai/schemas'
import { availabilityOf, clearAiFeatureCache, getAiFeature, loadAiFeature, saveAiFeature } from '@/features/ai/server/settings'

const actor = { userId: 'u1' }
const withJev = { ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: 'jev-latest' } }

beforeEach(() => {
  clearAiFeatureCache()
  mocks.doc = null
  mocks.docs = {}
  mocks.jevConfigured = false
  mocks.exaConfigured = false
  mocks.updateOne.mockClear()
})

describe('uso "Agente Garimpeiro" (ZC-50)', () => {
  const on = { ...DEFAULT_GARIMPEIRO_FEATURE, enabled: true, provider: 'openai' as const, model: 'gpt-5' }

  it('sem configuração salva, nasce desligado com os dados de fábrica e o Exa.ai', async () => {
    const dto = await getAiFeature('garimpeiro')
    expect(dto.isDefault).toBe(true)
    expect(dto.settings).toMatchObject({ enabled: false, motorBusca: 'exa' })
    expect(dto.settings.dadosObrigatorios.map((item) => item.campo)).toEqual(['nomeFantasia', 'whatsapp'])
  })

  it('ligar com o motor de busca sem integração → 409 SEARCH_ENGINE_NOT_CONFIGURED apontando o motor, sem gravar', async () => {
    await expect(saveAiFeature('garimpeiro', on, actor)).rejects.toMatchObject({ status: 409, code: 'SEARCH_ENGINE_NOT_CONFIGURED', message: expect.stringContaining('Exa.ai') })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('motores de reserva (ZC-85): Exa.ai sem chave com o Nativo de reserva liga e grava a lista na ordem', async () => {
    await saveAiFeature('garimpeiro', { ...on, motoresReserva: ['nativo'] }, actor)
    expect(mocks.updateOne).toHaveBeenCalledWith({ feature: 'garimpeiro' }, expect.objectContaining({ $set: expect.objectContaining({ settings: expect.objectContaining({ motorBusca: 'exa', motoresReserva: ['nativo'] }) }) }), { upsert: true })
    mocks.updateOne.mockClear()
    await saveAiFeature('garimpeiro', { ...on, motorBusca: 'nativo', motoresReserva: [] }, actor)
    expect(mocks.updateOne).toHaveBeenCalled()
  })

  it('configuração salva antes das reservas (`motorBusca: "exa"`) vale como principal, com a lista vazia', async () => {
    const { motoresReserva: _reservas, ...legacy } = DEFAULT_GARIMPEIRO_FEATURE
    void _reservas
    mocks.doc = { settings: { ...legacy, enabled: true, provider: 'openai', model: 'gpt-5', motorBusca: 'exa' }, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('garimpeiro')
    expect(isDefault).toBe(false)
    expect(settings).toMatchObject({ enabled: true, motorBusca: 'exa', motoresReserva: [] })
  })

  it('reserva igual ao principal, repetida ou sem escolha é recusada no item', () => {
    const issues = (motoresReserva: unknown[]) => garimpeiroFeatureSchema.safeParse({ ...on, motoresReserva }).error?.issues.map((issue) => [issue.path.join('.'), issue.message]) ?? []
    expect(issues(['exa'])).toEqual([['motoresReserva.0', 'Igual ao motor principal']])
    expect(issues(['nativo', 'nativo'])).toEqual([['motoresReserva.1', 'Repetido na lista de reservas']])
    expect(issues([null])).toEqual([['motoresReserva.0', 'Escolha o motor de reserva']])
    expect(issues(['nativo'])).toEqual([])
  })

  it('pontuação com o JEV sem o JEV configurado → 409 JEV_NOT_CONFIGURED; com tudo configurado, grava', async () => {
    mocks.exaConfigured = true
    await expect(saveAiFeature('garimpeiro', { ...on, jev: { enabled: true, model: 'jev-latest', fallbacks: [] } }, actor)).rejects.toMatchObject({ status: 409, code: 'JEV_NOT_CONFIGURED' })
    await saveAiFeature('garimpeiro', on, actor)
    expect(mocks.updateOne).toHaveBeenCalledWith({ feature: 'garimpeiro' }, expect.anything(), { upsert: true })
  })
})

describe('decisões com o JEV na configuração do Agente Vendedor', () => {
  it('configuração salva antes do JEV carrega com as decisões desligadas', async () => {
    const { jev: _jev, ...legacy } = DEFAULT_SALES_AGENT_FEATURE
    mocks.doc = { settings: legacy, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('sales-agent')
    expect(isDefault).toBe(false)
    expect(settings.jev).toEqual({ enabled: false, model: null, fallbacks: [] })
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
        expect(mocks.updateOne).toHaveBeenCalledWith({ feature: 'sales-agent' }, expect.objectContaining({ $set: expect.objectContaining({ settings: expect.objectContaining({ jev: { enabled: true, model: 'jev-latest', fallbacks: [] } }) }) }), { upsert: true })
  })
})

describe('retenção dos logs do Simulador (ZC-70)', () => {
  it('padrão 7 dias; documento salvo antes do campo carrega com 7', async () => {
    expect(DEFAULT_SALES_AGENT_FEATURE.simulatorLogDays).toBe(7)
    const { simulatorLogDays: _days, ...legacy } = DEFAULT_SALES_AGENT_FEATURE
    mocks.doc = { settings: legacy, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('sales-agent')
    expect(isDefault).toBe(false)
    expect(settings.simulatorLogDays).toBe(7)
  })

  it('aceita de 1 a 365 dias inteiros; fora disso recusa com mensagem pt-BR', () => {
    const issue = (value: unknown) => salesAgentFeatureSchema.safeParse({ ...DEFAULT_SALES_AGENT_FEATURE, simulatorLogDays: value }).error?.issues.find((item) => item.path[0] === 'simulatorLogDays')?.message
    expect(issue(1)).toBeUndefined()
    expect(issue(365)).toBeUndefined()
    expect(issue(0)).toBe('Mínimo 1 dia')
    expect(issue(366)).toBe('Máximo 365 dias')
    expect(issue(1.5)).toBe('Use um número inteiro')
  })
})

describe('lista de fallbacks dos usos de IA', () => {
  const legacySummary = { enabled: true, provider: 'openai', model: 'gpt-5', variant: null, temperature: 0.4, maxOutputTokens: null, instructions: 'Instruções próprias', maxLength: 120 }
  const reserva = { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null }

  it('configuração salva antes do fallback carrega como está, com a lista vazia (não volta ao padrão)', async () => {
    mocks.doc = { settings: legacySummary, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('summary')
    expect(isDefault).toBe(false)
    expect(settings).toMatchObject({ instructions: 'Instruções próprias', temperature: 0.4, fallbacks: [] })
  })

  it('configuração salva com UM fallback vira lista de um item; com `fallback: null`, lista vazia', async () => {
    mocks.doc = { settings: { ...legacySummary, fallback: reserva }, updatedAt: new Date() }
    const one = await loadAiFeature('summary')
    expect(one.isDefault).toBe(false)
    expect(one.settings.fallbacks).toEqual([reserva])
    expect('fallback' in one.settings).toBe(false)
    clearAiFeatureCache()
    mocks.doc = { settings: { ...legacySummary, fallback: null }, updatedAt: new Date() }
    expect((await loadAiFeature('summary')).settings.fallbacks).toEqual([])
  })

  it('Decisões com o JEV: modelo de reserva salvo vira lista de um item; salvo antes do fallback mantém o modelo', async () => {
    mocks.doc = { settings: { ...DEFAULT_SALES_AGENT_FEATURE, fallbacks: undefined, jev: { enabled: true, model: 'jev-latest' } }, updatedAt: new Date() }
    const { settings, isDefault } = await loadAiFeature('sales-agent')
    expect(isDefault).toBe(false)
    expect(settings.jev).toEqual({ enabled: true, model: 'jev-latest', fallbacks: [] })
    clearAiFeatureCache()
    mocks.doc = { settings: { ...DEFAULT_SALES_AGENT_FEATURE, fallbacks: undefined, fallback: null, jev: { enabled: true, model: 'jev-latest', fallback: { provider: 'jev', model: 'jev-preview', variant: null } } }, updatedAt: new Date() }
    expect((await loadAiFeature('sales-agent')).settings.jev.fallbacks).toEqual([{ provider: 'jev', model: 'jev-preview', variant: null }])
  })

  it('gravar no formato antigo (`fallback`) também vira lista', async () => {
    await saveAiFeature('summary', { ...DEFAULT_SUMMARY_FEATURE, fallbacks: undefined, fallback: reserva } as never, actor)
    expect(mocks.updateOne).toHaveBeenCalledWith({ feature: 'summary' }, expect.objectContaining({ $set: expect.objectContaining({ settings: expect.objectContaining({ fallbacks: [reserva] }) }) }), { upsert: true })
  })

  it('cada item exige provedor e modelo (erro no índice), não repete o principal nem outro item', () => {
    const base = { ...DEFAULT_SUMMARY_FEATURE, enabled: true, provider: 'openai' as const, model: 'gpt-5' }
    const empty = summaryFeatureSchema.safeParse({ ...base, fallbacks: [reserva, { provider: null, model: null, variant: null }] })
    expect(!empty.success && empty.error.issues.map((issue) => issue.path.join('.'))).toEqual(['fallbacks.1.provider', 'fallbacks.1.model'])
    const same = summaryFeatureSchema.safeParse({ ...base, fallbacks: [{ provider: 'openai', model: 'gpt-5', variant: null }] })
    expect(!same.success && same.error.issues[0]?.message).toBe('Igual ao provedor e modelo principais')
    const repeated = summaryFeatureSchema.safeParse({ ...base, fallbacks: [reserva, reserva] })
    expect(!repeated.success && repeated.error.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([['fallbacks.1.model', 'Repetido na lista de fallbacks']])
    expect(summaryFeatureSchema.safeParse({ ...base, fallbacks: [reserva, { provider: 'vercel-gateway', model: 'openai/gpt-5', variant: 'high' }] }).success).toBe(true)
    expect(summaryFeatureSchema.safeParse({ ...base, fallbacks: [] }).success).toBe(true)
  })

  it('os fallbacks do Agente Vendedor precisam executar as ferramentas do CRM e não aceitam o JEV', () => {
    const base = { ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'openai' as const, model: 'gpt-5' }
    expect(salesAgentFeatureSchema.safeParse({ ...base, fallbacks: [{ provider: 'jev', model: 'jev-latest', variant: null }] }).success).toBe(false)
    expect(salesAgentFeatureSchema.safeParse({ ...base, fallbacks: [{ provider: 'opencode-go', model: 'kimi-k2', variant: null }, { provider: 'vercel-gateway', model: 'anthropic/claude-sonnet-4.5', variant: null }] }).success).toBe(true)
  })

  it('principal indisponível: um item utilizável da lista (mesmo o 2º) mantém o uso disponível', async () => {
    const result = await availabilityOf('transcription', { enabled: true, provider: 'anthropic', model: 'x', fallbacks: [{ provider: 'anthropic', model: 'y' }, { provider: 'openai', model: 'whisper-1', modo: 'dedicado' }] })
    expect(result.available).toBe(true)
    expect(result.reason).toContain('usando o provedor de reserva')
    const none = await availabilityOf('transcription', { enabled: true, provider: 'anthropic', model: 'x', fallbacks: [{ provider: 'anthropic', model: 'y' }] })
    expect(none.available).toBe(false)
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

  it('Vercel AI Gateway transcreve só pelo arquivo de áudio (sem modelo dedicado)', () => {
    const base = { enabled: true, provider: 'vercel-gateway' as const, model: 'google/gemini-3-flash', fallbacks: [], timeoutSeconds: 60 }
    expect(transcriptionFeatureSchema.safeParse({ ...base, modo: 'arquivo' }).success).toBe(true)
    expect(transcriptionFeatureSchema.safeParse({ ...base, modo: 'dedicado' }).success).toBe(false)
    const fallback = transcriptionFeatureSchema.safeParse({ ...base, provider: 'openai', model: 'whisper-1', modo: 'dedicado', fallbacks: [{ provider: 'vercel-gateway', model: 'xiaomi/mimo', modo: 'dedicado' }] })
    expect(!fallback.success && fallback.error.issues[0]?.path.join('.')).toBe('fallbacks.0.model')
  })

  it('grava auditado e avisa a tela em tempo real', async () => {
    await saveAiFeature('transcription', { enabled: true, provider: 'gemini', model: 'gemini-3.5-transcribe', modo: 'dedicado', fallbacks: [], timeoutSeconds: 60 }, actor)
    expect(mocks.updateOne).toHaveBeenCalledWith({ feature: 'transcription' }, expect.anything(), { upsert: true })
    expect(mocks.trigger).toHaveBeenCalledWith(['private-integration-ai_providers', 'private-integration-ai'], 'ai-feature-updated', { feature: 'transcription' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'FeatureIA', entidadeId: 'transcription' }))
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
    const fallback = knowledgeReadingFeatureSchema.safeParse({ ...base, provider: 'openai', model: 'gpt-5', fallbacks: [{ provider: 'opencode-go', model: 'm', variant: null }] })
    expect(fallback.success).toBe(false)
  })

  it('disponibilidade recusa provedor sem leitura de arquivo', async () => {
    const blocked = await availabilityOf('knowledge-reading', { enabled: true, provider: 'deepseek', model: 'x' })
    expect(blocked).toEqual({ available: false, reason: 'DeepSeek não lê PDF nem imagem: escolha outro provedor' })
  })
})

describe('avatar das respostas do Agente Assistente (ZC-32)', () => {
  it('documento antigo sem avatar e avatar parcial mantêm o resto da configuração', async () => {
    const { avatar: _avatar, ...legacy } = DEFAULT_ASSISTANT_FEATURE
    void _avatar
    mocks.docs['assistant'] = { settings: { ...legacy, displayName: 'Agente Oberon' }, updatedAt: new Date() }
    const old = await loadAiFeature('assistant')
    expect(old.isDefault).toBe(false)
    expect(old.settings.displayName).toBe('Agente Oberon')
    expect(old.settings.avatar).toEqual(DEFAULT_ASSISTANT_AVATAR)

    mocks.docs['assistant'] = { settings: { ...DEFAULT_ASSISTANT_FEATURE, displayName: 'Agente Oberon', avatar: { size: 40 } }, updatedAt: new Date() }
    clearAiFeatureCache()
    const partial = await loadAiFeature('assistant')
    expect(partial.isDefault).toBe(false)
    expect(partial.settings.displayName).toBe('Agente Oberon')
    expect(partial.settings.avatar).toEqual({ ...DEFAULT_ASSISTANT_AVATAR, size: 40 })
  })

  it('salvar o avatar publica no canal global de aparência; salvar o mesmo avatar não repete o evento', async () => {
    mocks.doc = { settings: DEFAULT_ASSISTANT_FEATURE, updatedAt: new Date() }
    mocks.publish.mockClear()
    await saveAiFeature('assistant', { ...DEFAULT_ASSISTANT_FEATURE, avatar: { ...DEFAULT_ASSISTANT_AVATAR, size: 36 } }, actor)
    expect(mocks.publish).toHaveBeenCalledWith(['private-assistant'], 'assistant-appearance-updated', {})

    // A próxima carga já vê o avatar salvo; salvar o mesmo avatar não repete o evento.
    mocks.doc = { settings: { ...DEFAULT_ASSISTANT_FEATURE, avatar: { ...DEFAULT_ASSISTANT_AVATAR, size: 36 } }, updatedAt: new Date() }
    clearAiFeatureCache()
    mocks.publish.mockClear()
    await saveAiFeature('assistant', { ...DEFAULT_ASSISTANT_FEATURE, avatar: { ...DEFAULT_ASSISTANT_AVATAR, size: 36 } }, actor)
    expect(mocks.publish).not.toHaveBeenCalledWith(['private-assistant'], 'assistant-appearance-updated', {})
    expect(mocks.trigger).toHaveBeenCalledWith(['private-integration-ai_providers', 'private-integration-ai'], 'ai-feature-updated', { feature: 'assistant' })
  })

  it('ZC-91: a leitura leva a política do nome aposentado para o substituto (a consulta da tela desligada continua desligada)', async () => {
    mocks.docs['assistant'] = { settings: { ...DEFAULT_ASSISTANT_FEATURE, disabledTools: ['tela_elementos_listar', 'ferramentas_carregar'], confirmationOverrides: { tela_elementos_listar: true } }, updatedAt: new Date() }
    clearAiFeatureCache()
    const loaded = await loadAiFeature('assistant')
    expect(loaded.isDefault).toBe(false)
    expect(loaded.settings.disabledTools).toEqual(['tela_consultar'])
    expect(loaded.settings.confirmationOverrides).toEqual({ tela_consultar: true })
  })
})
