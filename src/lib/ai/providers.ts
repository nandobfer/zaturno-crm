/**
 * Provedores de IA (módulo PURO, usado pela tela e pelo servidor). Cada provedor é uma
 * integração-filha de "Inteligência artificial" (`ai`) no catálogo de integrações — cópia do
 * módulo de IA do my-tasks, com os provedores do CRM.
 */

import type { IntegrationId } from "@/lib/integrations/catalog"

/**
 * Lista PADRÃO de provedores, na ordem exibida em todo o app (Google, OpenAI, Anthropic, OpenCode Go,
 * DeepSeek, Command Code, Vercel AI Gateway, JEV). Telas e seletores derivam desta lista; não há lista paralela por tela.
 */
export const AI_PROVIDER_IDS = ["gemini", "openai", "anthropic", "opencode-go", "deepseek", "command-code", "vercel-gateway", "jev"] as const
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number]

/** Provedores que geram texto — os únicos aceitos como provedor principal dos usos de IA (o JEV fica de fora). */
export const AI_TEXT_PROVIDER_IDS = ["gemini", "openai", "anthropic", "opencode-go", "deepseek", "command-code", "vercel-gateway"] as const
export type AiTextProviderId = (typeof AI_TEXT_PROVIDER_IDS)[number]

export interface AiProviderDef {
    readonly id: AiProviderId
    readonly integrationId: IntegrationId
    readonly name: string
    /** Gera texto pela Vercel AI SDK. O JEV decide de forma estruturada e não gera texto. */
    readonly supportsTextGeneration: boolean
    /** Aceita temperatura e máximo de tokens. */
    readonly supportsSampling: boolean
    /** Executa as ferramentas (tools) do CRM — exigido pelo Agente Vendedor. */
    readonly supportsTools: boolean
    /** Entende foto (e áudio) enviados pelo cliente. */
    readonly supportsImage: boolean
    readonly supportsAudio: boolean
    /** Transcreve áudio (speech-to-text) pela AI SDK — usado pela "Transcrição de áudio". */
    readonly supportsTranscription: boolean
    /** Lê PDF e imagem enviados como arquivo — exigido pela "Leitura de documentos" da base de conhecimento. */
    readonly supportsFiles: boolean
    /** Rótulo da escolha de "variante" do modelo (vazio = sem variante). */
    readonly variantLabel: string
    /**
     * Custo na aba Consumo: `tariff` = tarifa fixa sobre os tokens (JEV); `reported` = valor cobrado
     * informado pelo provedor em cada chamada e gravado no registro (Vercel AI Gateway); `null` = não medido.
     */
    readonly usageCost: AiUsageCostSource
}

export type AiUsageCostSource = "tariff" | "reported" | null

export const AI_PROVIDERS: readonly AiProviderDef[] = [
    { id: "gemini", integrationId: "ai_gemini", name: "Google", supportsTextGeneration: true, supportsSampling: true, supportsTools: true, supportsImage: true, supportsAudio: true, supportsTranscription: true, supportsFiles: true, variantLabel: "Raciocínio (thinking)", usageCost: null },
    { id: "openai", integrationId: "ai_openai", name: "OpenAI", supportsTextGeneration: true, supportsSampling: true, supportsTools: true, supportsImage: true, supportsAudio: false, supportsTranscription: true, supportsFiles: true, variantLabel: "Esforço de raciocínio", usageCost: null },
    { id: "anthropic", integrationId: "ai_anthropic", name: "Anthropic", supportsTextGeneration: true, supportsSampling: true, supportsTools: true, supportsImage: true, supportsAudio: false, supportsTranscription: false, supportsFiles: true, variantLabel: "", usageCost: null },
    // Só inferência pela API do gateway do Go (assinatura OpenCode Go). Imagem depende do modelo: o turno trata como texto.
    { id: "opencode-go", integrationId: "ai_opencode_go", name: "OpenCode Go", supportsTextGeneration: true, supportsSampling: true, supportsTools: true, supportsImage: false, supportsAudio: false, supportsTranscription: false, supportsFiles: false, variantLabel: "Esforço de raciocínio", usageCost: null },
    { id: "deepseek", integrationId: "ai_deepseek", name: "DeepSeek", supportsTextGeneration: true, supportsSampling: true, supportsTools: true, supportsImage: false, supportsAudio: false, supportsTranscription: false, supportsFiles: false, variantLabel: "", usageCost: null },
    // Provider API do Command Code. Imagem depende do modelo (o turno trata como texto); áudio e arquivo são recusados pela API.
    { id: "command-code", integrationId: "ai_command_code", name: "Command Code", supportsTextGeneration: true, supportsSampling: true, supportsTools: true, supportsImage: false, supportsAudio: false, supportsTranscription: false, supportsFiles: false, variantLabel: "Esforço de raciocínio", usageCost: null },
    // Vercel AI Gateway: modelos de vários provedores (`provedor/modelo`). Ferramentas, foto, áudio e arquivos
    // ficam ligados — quem decide se entende é o modelo escolhido. Sem transcrição dedicada (só pelo arquivo).
    { id: "vercel-gateway", integrationId: "ai_vercel_gateway", name: "Vercel AI Gateway", supportsTextGeneration: true, supportsSampling: true, supportsTools: true, supportsImage: true, supportsAudio: true, supportsTranscription: false, supportsFiles: true, variantLabel: "Esforço de raciocínio", usageCost: "reported" },
    // JEV (TypeSafe): decisão estruturada, usada como ferramenta de decisão pelos agentes (`jev-tool.ts`).
    { id: "jev", integrationId: "ai_jev", name: "JEV", supportsTextGeneration: false, supportsSampling: false, supportsTools: false, supportsImage: false, supportsAudio: false, supportsTranscription: false, supportsFiles: false, variantLabel: "", usageCost: "tariff" },
]

/** Provedores que transcrevem áudio em algum modo (aba "Transcrição de áudio"). */
export const AI_TRANSCRIPTION_PROVIDER_IDS = ["gemini", "openai", "vercel-gateway"] as const
export type AiTranscriptionProviderId = (typeof AI_TRANSCRIPTION_PROVIDER_IDS)[number]

/** Provedores com modelo de transcrição DEDICADA (speech-to-text da AI SDK). */
export const AI_DEDICATED_TRANSCRIPTION_PROVIDER_IDS = ["gemini", "openai"] as const
export type AiDedicatedTranscriptionProviderId = (typeof AI_DEDICATED_TRANSCRIPTION_PROVIDER_IDS)[number]

/**
 * Modelos de transcrição conhecidos por provedor. A REST de modelos dos provedores não marca quais
 * transcrevem, então a lista é fixa (com os ids aceitos pela AI SDK).
 */
export const AI_TRANSCRIPTION_MODELS: Record<AiDedicatedTranscriptionProviderId, readonly AiModelDto[]> = {
    openai: [
        { id: "gpt-4o-mini-transcribe", name: "GPT-4o mini Transcribe", variants: [], group: null, contextWindow: null },
        { id: "gpt-4o-transcribe", name: "GPT-4o Transcribe", variants: [], group: null, contextWindow: null },
        { id: "whisper-1", name: "Whisper", variants: [], group: null, contextWindow: null },
    ],
    gemini: [{ id: "gemini-3.5-transcribe", name: "Gemini 3.5 Transcribe", variants: [], group: null, contextWindow: null }],
}

export function isAiTranscriptionProviderId(value: string): value is AiTranscriptionProviderId {
    return (AI_TRANSCRIPTION_PROVIDER_IDS as readonly string[]).includes(value)
}

export function isAiDedicatedTranscriptionProviderId(value: string): value is AiDedicatedTranscriptionProviderId {
    return (AI_DEDICATED_TRANSCRIPTION_PROVIDER_IDS as readonly string[]).includes(value)
}

/**
 * Como o áudio vira texto: `dedicado` = modelo de transcrição (speech-to-text) da AI SDK;
 * `arquivo` = modelo comum que ouve áudio, recebendo o arquivo numa geração de texto.
 */
export const AI_TRANSCRIPTION_MODES = ["dedicado", "arquivo"] as const
export type AiTranscriptionMode = (typeof AI_TRANSCRIPTION_MODES)[number]

/** Modos de transcrição que o provedor oferece (vazio = não transcreve). */
export function transcriptionModesOf(provider: Pick<AiProviderDef, "id" | "supportsTranscription" | "supportsAudio" | "supportsTextGeneration">): AiTranscriptionMode[] {
    const modes: AiTranscriptionMode[] = []
    if (provider.supportsTranscription && isAiDedicatedTranscriptionProviderId(provider.id)) modes.push("dedicado")
    if (provider.supportsAudio && provider.supportsTextGeneration) modes.push("arquivo")
    return modes
}

export function supportsTranscriptionMode(providerId: AiProviderId, mode: AiTranscriptionMode): boolean {
    return transcriptionModesOf(getAiProvider(providerId)).includes(mode)
}

/** O modelo está no catálogo fixo de transcrição dedicada do provedor? */
export function isDedicatedTranscriptionModel(providerId: AiProviderId, modelId: string): boolean {
    return isAiDedicatedTranscriptionProviderId(providerId) && AI_TRANSCRIPTION_MODELS[providerId].some((model) => model.id === modelId)
}

export function getAiProvider(id: AiProviderId): AiProviderDef {
    return AI_PROVIDERS.find((provider) => provider.id === id)!
}

export function isAiProviderId(value: string): value is AiProviderId {
    return (AI_PROVIDER_IDS as readonly string[]).includes(value)
}

export function isAiTextProviderId(value: string): value is AiTextProviderId {
    return (AI_TEXT_PROVIDER_IDS as readonly string[]).includes(value)
}

export function aiProviderOfIntegration(integrationId: IntegrationId): AiProviderDef | undefined {
    return AI_PROVIDERS.find((provider) => provider.integrationId === integrationId)
}

/** Modelo disponível num provedor. */
export interface AiModelDto {
    id: string
    name: string
    /** Variantes aceitas (Gemini: níveis de thinking; OpenAI, OpenCode Go e Vercel AI Gateway: esforço de raciocínio). */
    variants: string[]
    /** Grupo exibido na lista (OpenCode Go: família de API do modelo; Vercel AI Gateway: provedor dono). */
    group: string | null
    contextWindow: number | null
}

/** Situação de um provedor para escolha nos usos de IA. */
export interface AiProviderStatusDto {
    id: AiProviderId
    integrationId: IntegrationId
    name: string
    configured: boolean
    /** Configurado e com o último teste verde ou amarelo. */
    connected: boolean
    supportsTextGeneration: boolean
    supportsTools: boolean
    supportsImage: boolean
    supportsAudio: boolean
    supportsTranscription: boolean
    supportsFiles: boolean
    supportsSampling: boolean
    variantLabel: string
}

export const GEMINI_THINKING_LEVELS = ["low", "medium", "high"] as const
export const OPENAI_REASONING_EFFORTS = ["low", "medium", "high"] as const
