/**
 * Provedores de IA no CRM (módulo PURO, usado pela tela e pelo servidor; ZC-75). A lista, os nomes e as integrações
 * de cada provedor vêm do módulo `/ia` da biblioteca (provedores fixos e customizados, filhos de "Provedores de IA");
 * aqui ficam só as CAPACIDADES que os agentes do Zaturno exigem e que a biblioteca não descreve: executar as
 * ferramentas do CRM, entender foto/áudio do cliente, ler PDF e transcrever áudio (com os modelos de transcrição).
 */

import {
    getAiProvider as libProvider,
    isAiProviderId as isLibAiProviderId,
    isAiTextProviderId as isLibAiTextProviderId,
    isCustomAiProviderId,
    type AiBuiltinProviderId,
    type AiCustomProviderId,
    type AiModelDto,
    type AiProviderId,
    type AiTextProviderId,
} from "@nandobfer/integracoes/ia"

export type { AiModelDto, AiProviderId, AiTextProviderId, AiCustomProviderId }
export { isCustomAiProviderId }

/**
 * Provedores fixos na ordem exibida em todo o app (Gemini, OpenAI, Anthropic, OpenCode Go, DeepSeek, Command Code,
 * Vercel AI Gateway, JEV e o OpenCode de sessão). Os customizados entram depois, na ordem de cadastro.
 */
export const AI_PROVIDER_IDS = ["gemini", "openai", "anthropic", "opencode-go", "deepseek", "command-code", "vercel-gateway", "jev", "opencode"] as const satisfies readonly AiBuiltinProviderId[]

/** Provedores fixos que geram texto (o JEV fica de fora). Os customizados também geram texto. */
export const AI_TEXT_PROVIDER_IDS = ["gemini", "openai", "anthropic", "opencode-go", "deepseek", "command-code", "vercel-gateway", "opencode"] as const satisfies readonly AiBuiltinProviderId[]

/** O que o provedor oferece aos agentes do Zaturno. */
export interface AiProviderCapabilities {
    /** Gera texto pela Vercel AI SDK. O JEV decide de forma estruturada e não gera texto. */
    readonly supportsTextGeneration: boolean
    /** Aceita temperatura e máximo de tokens. */
    readonly supportsSampling: boolean
    /** Executa as ferramentas (tools) do CRM — exigido pelo Agente Atendente, Garimpeiro e Assistente. */
    readonly supportsTools: boolean
    /** Entende foto (e áudio) enviados pelo cliente. */
    readonly supportsImage: boolean
    readonly supportsAudio: boolean
    /** Transcreve áudio (speech-to-text) pela AI SDK — usado pela "Transcrição de áudio". */
    readonly supportsTranscription: boolean
    /** Lê PDF e imagem enviados como arquivo — exigido pela "Leitura de documentos" da base de conhecimento. */
    readonly supportsFiles: boolean
}

export interface AiProviderDef extends AiProviderCapabilities {
    readonly id: AiProviderId
    readonly integrationId: string
    readonly name: string
    /** Rótulo da escolha de "variante" do modelo. */
    readonly variantLabel: string
}

const NONE: AiProviderCapabilities = { supportsTextGeneration: true, supportsSampling: true, supportsTools: false, supportsImage: false, supportsAudio: false, supportsTranscription: false, supportsFiles: false }

const CAPABILITIES: Record<(typeof AI_PROVIDER_IDS)[number], AiProviderCapabilities> = {
    gemini: { ...NONE, supportsTools: true, supportsImage: true, supportsAudio: true, supportsTranscription: true, supportsFiles: true },
    openai: { ...NONE, supportsTools: true, supportsImage: true, supportsTranscription: true, supportsFiles: true },
    anthropic: { ...NONE, supportsTools: true, supportsImage: true, supportsFiles: true },
    // Só inferência pela API do gateway do Go. Imagem depende do modelo: o turno trata como texto.
    "opencode-go": { ...NONE, supportsTools: true },
    deepseek: { ...NONE, supportsTools: true },
    // Provider API do Command Code. Imagem depende do modelo; áudio e arquivo são recusados pela API.
    "command-code": { ...NONE, supportsTools: true },
    // Vercel AI Gateway: modelos de vários provedores (`provedor/modelo`); quem decide se entende é o modelo escolhido.
    // Sem transcrição dedicada (só pelo arquivo).
    "vercel-gateway": { ...NONE, supportsTools: true, supportsImage: true, supportsAudio: true, supportsFiles: true },
    // JEV (TypeSafe): decisão estruturada, usada como decisão auxiliar dos agentes.
    jev: { ...NONE, supportsTextGeneration: false, supportsSampling: false },
    // OpenCode de sessão (servidor OpenCode): as ferramentas são as do servidor, não as do CRM; sem amostragem.
    opencode: { ...NONE, supportsSampling: false },
}

/**
 * Provedor customizado (OpenAI compatible, ZC-75, D5): gera texto e executa as ferramentas do CRM; não lê arquivo nem
 * transcreve (a biblioteca não informa o que o endpoint aceita).
 */
const CUSTOM_CAPABILITIES: AiProviderCapabilities = { ...NONE, supportsTools: true }

function capabilitiesOf(id: AiProviderId): AiProviderCapabilities {
    return isCustomAiProviderId(id) ? CUSTOM_CAPABILITIES : CAPABILITIES[id as (typeof AI_PROVIDER_IDS)[number]]
}

export function getAiProvider(id: AiProviderId): AiProviderDef {
    const def = libProvider(id)
    return { id: def.id, integrationId: def.integrationId, name: def.name, variantLabel: def.variantLabel, ...capabilitiesOf(id) }
}

/** Provedores fixos, na ordem do app. */
export const AI_PROVIDERS: readonly AiProviderDef[] = AI_PROVIDER_IDS.map(getAiProvider)

export function isAiProviderId(value: string): value is AiProviderId {
    return isLibAiProviderId(value)
}

export function isAiTextProviderId(value: string): value is AiTextProviderId {
    return isLibAiTextProviderId(value)
}

export function aiProviderOfIntegration(integrationId: string): AiProviderDef | undefined {
    const fixed = AI_PROVIDERS.find((provider) => provider.integrationId === integrationId)
    if (fixed) return fixed
    const slug = /^ai_custom_(.+)$/.exec(integrationId)?.[1]
    return slug ? getAiProvider(`custom-${slug}`) : undefined
}

/** Provedores que transcrevem áudio em algum modo (aba "Transcrição de áudio"). */
export const AI_TRANSCRIPTION_PROVIDER_IDS = ["gemini", "openai", "vercel-gateway"] as const
export type AiTranscriptionProviderId = (typeof AI_TRANSCRIPTION_PROVIDER_IDS)[number]

/** Provedores com modelo de transcrição DEDICADA (speech-to-text da AI SDK). */
export const AI_DEDICATED_TRANSCRIPTION_PROVIDER_IDS = ["gemini", "openai"] as const
export type AiDedicatedTranscriptionProviderId = (typeof AI_DEDICATED_TRANSCRIPTION_PROVIDER_IDS)[number]

const transcriptionModel = (id: string, name: string): AiModelDto => ({ id, name, variants: [], group: null, contextWindow: null, free: false })

/**
 * Modelos de transcrição conhecidos por provedor. A REST de modelos dos provedores não marca quais
 * transcrevem, então a lista é fixa (com os ids aceitos pela AI SDK).
 */
export const AI_TRANSCRIPTION_MODELS: Record<AiDedicatedTranscriptionProviderId, readonly AiModelDto[]> = {
    openai: [transcriptionModel("gpt-4o-mini-transcribe", "GPT-4o mini Transcribe"), transcriptionModel("gpt-4o-transcribe", "GPT-4o Transcribe"), transcriptionModel("whisper-1", "Whisper")],
    gemini: [transcriptionModel("gemini-3.5-transcribe", "Gemini 3.5 Transcribe")],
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

/** Situação de um provedor para escolha nos agentes (a da biblioteca, com as capacidades do CRM). */
export interface AiProviderStatusDto extends AiProviderCapabilities {
    id: AiProviderId
    integrationId: string
    name: string
    configured: boolean
    /** Configurado e com o último teste verde ou amarelo. */
    connected: boolean
    variantLabel: string
}
