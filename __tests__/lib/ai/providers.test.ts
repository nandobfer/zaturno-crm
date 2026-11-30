import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: vi.fn() }))

import { generateAi } from '@/lib/ai/generate'
import { AI_PROVIDER_IDS, AI_PROVIDERS, AI_TEXT_PROVIDER_IDS, getAiProvider, isAiProviderId, isAiTextProviderId } from '@/lib/ai/providers'
import { DEFAULT_SALES_AGENT_FEATURE, salesAgentFeatureSchema, summaryFeatureSchema, DEFAULT_SUMMARY_FEATURE } from '@/features/ai/schemas'

describe('lista padrão de provedores (ZC-75: a do módulo /ia, com as capacidades do CRM)', () => {
  it('é a mesma em todo o app: Gemini, OpenAI, Anthropic, OpenCode Go, DeepSeek, Command Code, Vercel AI Gateway, JEV e OpenCode, nesta ordem', () => {
    expect([...AI_PROVIDER_IDS]).toEqual(['gemini', 'openai', 'anthropic', 'opencode-go', 'deepseek', 'command-code', 'vercel-gateway', 'jev', 'opencode'])
    expect(AI_PROVIDERS.map((provider) => provider.id)).toEqual([...AI_PROVIDER_IDS])
    expect(AI_PROVIDERS.map((provider) => provider.name)).toEqual(['Gemini', 'OpenAI', 'Anthropic', 'OpenCode Go', 'DeepSeek', 'Command Code', 'Vercel AI Gateway', 'JEV', 'OpenCode'])
    expect(AI_PROVIDERS.map((provider) => provider.integrationId)).toEqual(['ai_gemini', 'ai_openai', 'ai_anthropic', 'ai_opencode_go', 'ai_deepseek', 'ai_command_code', 'ai_vercel_gateway', 'ai_jev', 'ai_opencode'])
  })

  it('o OpenCode de sessão gera texto, mas não executa as ferramentas do CRM; o OpenCode Go executa', () => {
    expect(isAiProviderId('opencode')).toBe(true)
    expect([...AI_TEXT_PROVIDER_IDS]).toEqual(['gemini', 'openai', 'anthropic', 'opencode-go', 'deepseek', 'command-code', 'vercel-gateway', 'opencode'])
    expect(getAiProvider('opencode')).toMatchObject({ supportsTextGeneration: true, supportsTools: false, supportsSampling: false })
    expect(getAiProvider('opencode-go')).toMatchObject({ integrationId: 'ai_opencode_go', supportsTextGeneration: true, supportsTools: true, supportsSampling: true })
  })

  it('o Command Code gera texto com as ferramentas do CRM, sem imagem, áudio, arquivo nem transcrição', () => {
    expect(isAiTextProviderId('command-code')).toBe(true)
    expect(getAiProvider('command-code')).toEqual({
      id: 'command-code',
      integrationId: 'ai_command_code',
      name: 'Command Code',
      supportsTextGeneration: true,
      supportsSampling: true,
      supportsTools: true,
      supportsImage: false,
      supportsAudio: false,
      supportsTranscription: false,
      supportsFiles: false,
      variantLabel: 'Esforço de raciocínio',
    })
  })

  it('provedor customizado (D5): gera texto e executa as ferramentas, sem ler arquivo nem transcrever', () => {
    expect(isAiTextProviderId('custom-meu-llm')).toBe(true)
    expect(getAiProvider('custom-meu-llm')).toMatchObject({ integrationId: 'ai_custom_meu-llm', supportsTextGeneration: true, supportsTools: true, supportsFiles: false, supportsTranscription: false, supportsAudio: false })
    expect(salesAgentFeatureSchema.safeParse({ ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'custom-meu-llm', model: 'm1', fallbacks: [{ provider: 'custom-outro', model: 'm2', variant: null }] }).success).toBe(true)
    expect(salesAgentFeatureSchema.safeParse({ ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'custom-', model: 'm1' }).success).toBe(false)
  })
})

describe('provedor JEV', () => {
  it('é um provedor de decisão estruturada, ligado à integração ai_jev', () => {
    const jev = getAiProvider('jev')
    expect(jev).toMatchObject({ integrationId: 'ai_jev', supportsTextGeneration: false, supportsTools: false })
    expect(AI_PROVIDERS.filter((provider) => provider.id !== 'jev').every((provider) => provider.supportsTextGeneration)).toBe(true)
    expect(isAiTextProviderId('jev')).toBe(false)
    expect(isAiTextProviderId('gemini')).toBe(true)
  })

  it('não gera texto: generateAi recusa sem chamar o provedor', async () => {
    const result = await generateAi({ provider: 'jev', model: 'jev-latest', instructions: 'x', prompt: 'y', usage: { feature: 'summary' } })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toContain('não gera texto')
  })

  it('não pode ser o provedor principal de um uso de IA', () => {
    expect(summaryFeatureSchema.safeParse({ ...DEFAULT_SUMMARY_FEATURE, enabled: true, provider: 'jev', model: 'jev-latest' }).success).toBe(false)
    expect(salesAgentFeatureSchema.safeParse({ ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'jev', model: 'jev-latest' }).success).toBe(false)
  })
})

describe('decisões com o JEV no uso Agente Vendedor', () => {
  it('nascem desligadas', () => {
    expect(DEFAULT_SALES_AGENT_FEATURE.jev).toEqual({ enabled: false, model: null, fallbacks: [] })
  })

  it('ligadas exigem o modelo do JEV', () => {
    const parsed = salesAgentFeatureSchema.safeParse({ ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: null, fallbacks: [] } })
    expect(parsed.success).toBe(false)
    expect(!parsed.success && parsed.error.issues[0]?.path).toEqual(['jev', 'model'])
    expect(salesAgentFeatureSchema.safeParse({ ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: 'jev-latest', fallbacks: [] } }).success).toBe(true)
  })
})
