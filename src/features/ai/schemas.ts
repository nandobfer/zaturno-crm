import { z } from "zod"
import {
    AI_PROVIDER_IDS,
    AI_TEXT_PROVIDER_IDS,
    AI_TRANSCRIPTION_MODES,
    AI_TRANSCRIPTION_PROVIDER_IDS,
    getAiProvider,
    isDedicatedTranscriptionModel,
    supportsTranscriptionMode,
    type AiProviderId,
    type AiTranscriptionMode,
    type AiTranscriptionProviderId,
} from "@/lib/ai/providers"
import type { AiModelChoice } from "@/lib/ai/fallback"
import {
    AI_INSTRUCTIONS_MAX,
    AI_MAX_OUTPUT_TOKENS_MAX,
    AI_MAX_OUTPUT_TOKENS_MIN,
    AI_TEMPERATURE_MAX,
    DEFAULT_CLASSIFICADOR_AFFINITIES_INSTRUCTIONS,
    DEFAULT_CLASSIFICADOR_EXPLANATION_INSTRUCTIONS,
    DEFAULT_CLASSIFICADOR_WEIGHTS_INSTRUCTIONS,
    DEFAULT_KNOWLEDGE_READING_INSTRUCTIONS,
    DEFAULT_SALES_AGENT_INSTRUCTIONS,
    DEFAULT_SUMMARY_INSTRUCTIONS,
    SALES_AGENT_GROUPING_DEFAULT,
    SALES_AGENT_MESSAGE_MAX_DEFAULT,
    SALES_AGENT_TIMEOUT_DEFAULT,
    SUMMARY_MAX_LENGTH_DEFAULT,
    SUMMARY_MAX_LENGTH_MAX,
    SUMMARY_MAX_LENGTH_MIN,
    KNOWLEDGE_READING_TIMEOUT_DEFAULT,
    KNOWLEDGE_READING_TIMEOUT_MAX,
    KNOWLEDGE_READING_TIMEOUT_MIN,
    TRANSCRIPTION_TIMEOUT_DEFAULT,
    TRANSCRIPTION_TIMEOUT_MAX,
    TRANSCRIPTION_TIMEOUT_MIN,
} from "./constants"
import { ASSISTANT_DEFAULT_FAB_COLOR, ASSISTANT_DEFAULT_NAME, ASSISTANT_FAB_COLORS, ASSISTANT_NAME_MAX, ASSISTANT_TITLE_INSTRUCTIONS_MAX, DEFAULT_ASSISTANT_INSTRUCTIONS, DEFAULT_ASSISTANT_TITLE_INSTRUCTIONS } from "@/features/assistant/constants"
import {
    ASSISTANT_AVATAR_BACKGROUNDS,
    ASSISTANT_AVATAR_FIELD_LABELS,
    ASSISTANT_AVATAR_LIMITS,
    ASSISTANT_AVATAR_RINGS,
    DEFAULT_ASSISTANT_AVATAR,
    type AssistantAvatarSettings,
} from "@/features/assistant/avatar"

/**
 * Provedor/modelo de reserva (fallback) de um seletor: tentado uma vez quando o principal falha no
 * provedor. `null` = sem fallback. Ligado na tela, nasce vazio e exige provedor e modelo.
 */
export function fallbackSchema<const P extends readonly [string, ...string[]]>(providers: P) {
    return z
        .object({
            provider: z.enum(providers, { error: "Escolha o provedor de reserva" }).nullable(),
            model: z.string().trim().max(200).nullable(),
            variant: z.string().trim().max(50).nullable(),
        })
        .nullable()
}

/**
 * Configuração salva (ou enviada) antes do fallback não traz o campo: vale "sem fallback" (`null`),
 * no uso e nas Decisões com o JEV. Só preenche o que falta; o resto passa pelo schema como veio.
 */
export function withFallbackDefaults<T>(value: T): T {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value
    const record = value as Record<string, unknown>
    const nested = record.jev && typeof record.jev === "object" && !Array.isArray(record.jev) ? (record.jev as Record<string, unknown>) : null
    const jev = nested ? { jev: { ...nested, fallback: nested.fallback ?? null } } : {}
    return { ...record, fallback: record.fallback ?? null, ...jev } as T
}

export type AiFallbackSettings = { provider: AiProviderId | null; model: string | null; variant: string | null } | null

/** Campos comuns de um uso de IA: provedor (só os que geram texto), modelo, amostragem e fallback. */
const modelFields = {
    enabled: z.boolean(),
    provider: z.enum(AI_TEXT_PROVIDER_IDS, { error: "Escolha um provedor que gere texto" }).nullable(),
    model: z.string().trim().max(200).nullable(),
    variant: z.string().trim().max(50).nullable(),
    temperature: z.number({ error: "Informe um número" }).min(0, "Mínimo 0").max(AI_TEMPERATURE_MAX, `Máximo ${AI_TEMPERATURE_MAX}`).nullable(),
    maxOutputTokens: z
        .number({ error: "Informe um número" })
        .int("Use um número inteiro")
        .min(AI_MAX_OUTPUT_TOKENS_MIN, `Mínimo ${AI_MAX_OUTPUT_TOKENS_MIN}`)
        .max(AI_MAX_OUTPUT_TOKENS_MAX, "Máximo 65.536")
        .nullable(),
    instructions: z.string().trim().min(1, "Informe as instruções").max(AI_INSTRUCTIONS_MAX, "Até 8.000 caracteres"),
    fallback: fallbackSchema(AI_TEXT_PROVIDER_IDS),
}

function requireModelWhenEnabled(value: { enabled: boolean; provider: string | null; model: string | null }, ctx: z.RefinementCtx) {
    if (!value.enabled) return
    if (!value.provider) ctx.addIssue({ code: "custom", path: ["provider"], message: "Selecione o provedor" })
    if (!value.model) ctx.addIssue({ code: "custom", path: ["model"], message: "Selecione o modelo" })
}

/**
 * Regras do fallback: ligado, exige provedor e modelo; não pode repetir o principal; e o provedor
 * precisa atender o que o uso exige (ferramentas do CRM no Agente Vendedor).
 */
function checkFallback(value: { provider: string | null; model: string | null; variant?: string | null; fallback: AiFallbackSettings }, ctx: z.RefinementCtx, options: { needsTools?: boolean; needsFiles?: boolean } = {}) {
    const fallback = value.fallback
    if (!fallback) return
    if (!fallback.provider) ctx.addIssue({ code: "custom", path: ["fallback", "provider"], message: "Selecione o provedor de reserva" })
    if (!fallback.model) ctx.addIssue({ code: "custom", path: ["fallback", "model"], message: "Selecione o modelo de reserva" })
    if (!fallback.provider || !fallback.model) return
    if (options.needsTools && !getAiProvider(fallback.provider).supportsTools) ctx.addIssue({ code: "custom", path: ["fallback", "provider"], message: `${getAiProvider(fallback.provider).name} não executa as ferramentas do CRM` })
    if (options.needsFiles && !getAiProvider(fallback.provider).supportsFiles) ctx.addIssue({ code: "custom", path: ["fallback", "provider"], message: `${getAiProvider(fallback.provider).name} não lê PDF nem imagem` })
    if (fallback.provider === value.provider && fallback.model === value.model && (fallback.variant ?? null) === (value.variant ?? null)) ctx.addIssue({ code: "custom", path: ["fallback", "model"], message: "Igual ao provedor e modelo principais" })
}

/** Decisões com o JEV: o agente consulta o JEV (ferramenta livre + pontos fixos) e segue a resposta. */
export const jevDecisionSchema = z
    .object({
        enabled: z.boolean(),
        model: z.string().trim().max(200).nullable(),
        /** Outro modelo do JEV, tentado quando o principal falha. */
        fallback: fallbackSchema(["jev"] as const),
    })
    .superRefine((value, ctx) => {
        if (value.enabled && !value.model) ctx.addIssue({ code: "custom", path: ["model"], message: "Selecione o modelo do JEV" })
        checkFallback({ provider: "jev", model: value.model, variant: null, fallback: value.fallback }, ctx)
    })

export type JevDecisionSettings = z.infer<typeof jevDecisionSchema>

export const DEFAULT_JEV_DECISION: JevDecisionSettings = { enabled: false, model: null, fallback: null }

/** Uso "Agente Vendedor" — mesmo schema na tela e na API. */
export const salesAgentFeatureSchema = z
    .object({
        ...modelFields,
        timeoutSeconds: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(10, "Mínimo 10 s").max(60, "Máximo 60 s"),
        groupingSeconds: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(0, "Mínimo 0 s").max(20, "Máximo 20 s"),
        maxMessageLength: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(200, "Mínimo 200").max(1000, "Máximo 1.000"),
        jev: jevDecisionSchema,
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallback(value, ctx, { needsTools: true })
    })

export type SalesAgentFeatureSettings = z.infer<typeof salesAgentFeatureSchema>

export const DEFAULT_SALES_AGENT_FEATURE: SalesAgentFeatureSettings = {
    enabled: false,
    provider: null,
    model: null,
    variant: null,
    temperature: null,
    maxOutputTokens: null,
    instructions: DEFAULT_SALES_AGENT_INSTRUCTIONS,
    fallback: null,
    timeoutSeconds: SALES_AGENT_TIMEOUT_DEFAULT,
    groupingSeconds: SALES_AGENT_GROUPING_DEFAULT,
    maxMessageLength: SALES_AGENT_MESSAGE_MAX_DEFAULT,
    jev: DEFAULT_JEV_DECISION,
}

/** Modelo do subagente de título do Agente Assistente (`provider: null` = usa o principal). */
export const assistantTitleModelSchema = z.object({
    provider: z.enum(AI_TEXT_PROVIDER_IDS, { error: "Escolha um provedor que gere texto" }).nullable(),
    model: z.string().trim().max(200).nullable(),
    variant: z.string().trim().max(50).nullable(),
})

const avatarNumber = (limits: { readonly min: number; readonly max: number }) =>
    z
        .number({ error: "Informe um número" })
        .int("Use um número inteiro")
        .min(limits.min, `Mínimo ${limits.min}`)
        .max(limits.max, `Máximo ${limits.max}`)

/** Avatar das respostas (ZC-32): o mesmo schema na tela, na API e na importação do JSON. `.strict()`. */
export const assistantAvatarSchema = z
    .strictObject({
        size: avatarNumber(ASSISTANT_AVATAR_LIMITS.size),
        markWidth: avatarNumber(ASSISTANT_AVATAR_LIMITS.markWidth),
        gap: avatarNumber(ASSISTANT_AVATAR_LIMITS.gap),
        offsetY: avatarNumber(ASSISTANT_AVATAR_LIMITS.offsetY),
        background: z.enum(ASSISTANT_AVATAR_BACKGROUNDS, { error: "Escolha o fundo do círculo" }),
        ring: z.enum(ASSISTANT_AVATAR_RINGS, { error: "Escolha o contorno do círculo" }),
        opacity: avatarNumber(ASSISTANT_AVATAR_LIMITS.opacity),
    })
    .describe("Avatar das respostas do assistente")

export type AssistantAvatarJsonResult = { ok: true; avatar: AssistantAvatarSettings } | { ok: false; errors: string[] }

/**
 * Importa o avatar em JSON: objeto obrigatório, chaves ausentes assumem o padrão e chave desconhecida ou
 * valor fora da faixa geram erro por campo. JSON inválido não altera nada (a tela só aplica o `ok`).
 */
export function parseAssistantAvatarJson(text: string): AssistantAvatarJsonResult {
    let value: unknown
    try {
        value = JSON.parse(text)
    } catch {
        return { ok: false, errors: ["JSON inválido: confira aspas, vírgulas e chaves."] }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, errors: ["Envie um objeto JSON com os campos do avatar."] }
    const parsed = assistantAvatarSchema.safeParse({ ...DEFAULT_ASSISTANT_AVATAR, ...(value as Record<string, unknown>) })
    if (!parsed.success)
        return {
            ok: false,
            errors: parsed.error.issues.map((issue) => {
                const field = issue.path[0]
                const label = typeof field === "string" ? ASSISTANT_AVATAR_FIELD_LABELS[field as keyof AssistantAvatarSettings] : undefined
                return label ? `${label}: ${issue.message}` : `Avatar: ${issue.message}`
            }),
        }
    return { ok: true, avatar: parsed.data }
}

/**
 * Uso "Agente Assistente" (ZC-20) — mesmo schema na tela e na API. Guarda as ferramentas DESLIGADAS (ferramenta
 * nova nasce ligada) e os ajustes de confirmação por ferramenta (ausente = padrão pelo risco).
 */
export const assistantFeatureSchema = z
    .object({
        ...modelFields,
        displayName: z.string().trim().min(1, "Informe o nome de exibição").max(ASSISTANT_NAME_MAX, `Até ${ASSISTANT_NAME_MAX} caracteres`),
        fabColor: z.enum(ASSISTANT_FAB_COLORS, { error: "Escolha a cor do botão" }),
        avatar: assistantAvatarSchema,
        title: assistantTitleModelSchema,
        titleInstructions: z.string().trim().min(1, "Informe as instruções do título").max(ASSISTANT_TITLE_INSTRUCTIONS_MAX, "Até 4.000 caracteres"),
        disabledTools: z.array(z.string().trim().min(1).max(120)).max(500),
        confirmationOverrides: z.record(z.string().trim().min(1).max(120), z.boolean()),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallback(value, ctx, { needsTools: true })
        if (value.title.provider && !value.title.model) ctx.addIssue({ code: "custom", path: ["title", "model"], message: "Selecione o modelo do título" })
        if (value.provider && !getAiProvider(value.provider).supportsTools) ctx.addIssue({ code: "custom", path: ["provider"], message: `${getAiProvider(value.provider).name} não executa as ferramentas do CRM` })
    })

export type AssistantFeatureSettings = z.infer<typeof assistantFeatureSchema>

export const DEFAULT_ASSISTANT_FEATURE: AssistantFeatureSettings = {
    enabled: false,
    provider: null,
    model: null,
    variant: null,
    temperature: null,
    maxOutputTokens: null,
    instructions: DEFAULT_ASSISTANT_INSTRUCTIONS,
    fallback: null,
    displayName: ASSISTANT_DEFAULT_NAME,
    fabColor: ASSISTANT_DEFAULT_FAB_COLOR,
    avatar: DEFAULT_ASSISTANT_AVATAR,
    title: { provider: null, model: null, variant: null },
    titleInstructions: DEFAULT_ASSISTANT_TITLE_INSTRUCTIONS,
    disabledTools: [],
    confirmationOverrides: {},
}

/** Uso "Resumo" (acabamento da necessidade da nota de passagem) — mesmo schema na tela e na API. */
export const summaryFeatureSchema = z
    .object({
        ...modelFields,
        maxLength: z
            .number({ error: "Informe um número" })
            .int("Use um número inteiro")
            .min(SUMMARY_MAX_LENGTH_MIN, `Mínimo ${SUMMARY_MAX_LENGTH_MIN}`)
            .max(SUMMARY_MAX_LENGTH_MAX, `Máximo ${SUMMARY_MAX_LENGTH_MAX}`),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallback(value, ctx)
    })

export type SummaryFeatureSettings = z.infer<typeof summaryFeatureSchema>

export const DEFAULT_SUMMARY_FEATURE: SummaryFeatureSettings = {
    enabled: false,
    provider: null,
    model: null,
    variant: null,
    temperature: null,
    maxOutputTokens: null,
    instructions: DEFAULT_SUMMARY_INSTRUCTIONS,
    fallback: null,
    maxLength: SUMMARY_MAX_LENGTH_DEFAULT,
}

/**
 * Interruptor GLOBAL do Agente Classificador (todas as empresas): desligado, nenhuma empresa classifica,
 * vê classes ou indicados. Sem provedor: a classificação é por regras fixas.
 */
export const classificadorFeatureSchema = z.object({ enabled: z.boolean() })
export type ClassificadorFeatureSettings = z.infer<typeof classificadorFeatureSchema>
export const DEFAULT_CLASSIFICADOR_FEATURE: ClassificadorFeatureSettings = { enabled: false }

/**
 * Subagentes de texto do Agente Classificador (explicação do "Por que" e sugestão de pesos e cortes):
 * provedor que gera texto, modelo, amostragem e instruções-base. Nada do que sugerem vale sem revisão.
 */
export const classificadorTextFeatureSchema = z.object({ ...modelFields }).superRefine((value, ctx) => {
    requireModelWhenEnabled(value, ctx)
    checkFallback(value, ctx)
})
export type ClassificadorTextFeatureSettings = z.infer<typeof classificadorTextFeatureSchema>

const classificadorTextDefaults = (instructions: string): ClassificadorTextFeatureSettings => ({ enabled: false, provider: null, model: null, variant: null, temperature: null, maxOutputTokens: null, instructions, fallback: null })
export const DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE = classificadorTextDefaults(DEFAULT_CLASSIFICADOR_EXPLANATION_INSTRUCTIONS)
export const DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE = classificadorTextDefaults(DEFAULT_CLASSIFICADOR_WEIGHTS_INSTRUCTIONS)

/**
 * Sugestão de produtos afins: provedor de texto OU o JEV (decisão estruturada). Com o JEV, o CRM monta
 * os pares candidatos pela compra conjunta e o JEV responde sim/não para cada par. O fallback pode
 * ser do outro tipo (texto ↔ JEV).
 */
export const classificadorAffinitiesFeatureSchema = z
    .object({
        ...modelFields,
        provider: z.enum(AI_PROVIDER_IDS, { error: "Escolha um provedor" }).nullable(),
        fallback: fallbackSchema(AI_PROVIDER_IDS),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallback(value, ctx)
    })
export type ClassificadorAffinitiesFeatureSettings = z.infer<typeof classificadorAffinitiesFeatureSchema>
export const DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE: ClassificadorAffinitiesFeatureSettings = { ...classificadorTextDefaults(DEFAULT_CLASSIFICADOR_AFFINITIES_INSTRUCTIONS) }

/** Fallback da transcrição: provedor que transcreve, modelo e o modo do próprio modelo escolhido. */
export const transcriptionFallbackSchema = z
    .object({
        provider: z.enum(AI_TRANSCRIPTION_PROVIDER_IDS, { error: "Escolha um provedor que transcreva áudio" }).nullable(),
        model: z.string().trim().max(200).nullable(),
        modo: z.enum(AI_TRANSCRIPTION_MODES, { error: "Escolha o modelo" }),
    })
    .nullable()

function checkTranscriptionModel(choice: { provider: AiTranscriptionProviderId | null; model: string | null; modo: AiTranscriptionMode }, ctx: z.RefinementCtx, path: (string | number)[]) {
    if (!choice.provider || !choice.model) return
    const name = getAiProvider(choice.provider).name
    if (choice.modo === "dedicado" && !isDedicatedTranscriptionModel(choice.provider, choice.model)) ctx.addIssue({ code: "custom", path, message: "Escolha um modelo de transcrição deste provedor" })
    if (choice.modo === "arquivo" && !supportsTranscriptionMode(choice.provider, "arquivo")) ctx.addIssue({ code: "custom", path, message: `${name} não ouve áudio: escolha um modelo de transcrição` })
}

/** Uso "Transcrição de áudio" (áudios recebidos no Atendimento) — mesmo schema na tela e na API. */
export const transcriptionFeatureSchema = z
    .object({
        enabled: z.boolean(),
        provider: z.enum(AI_TRANSCRIPTION_PROVIDER_IDS, { error: "Escolha um provedor que transcreva áudio" }).nullable(),
        model: z.string().trim().max(200).nullable(),
        /** Vem do grupo do modelo escolhido (sem padrão aqui: configuração antiga recebe `dedicado` ao carregar). */
        modo: z.enum(AI_TRANSCRIPTION_MODES, { error: "Escolha o modelo" }),
        fallback: transcriptionFallbackSchema,
        timeoutSeconds: z
            .number({ error: "Informe um número" })
            .int("Use um número inteiro")
            .min(TRANSCRIPTION_TIMEOUT_MIN, `Mínimo ${TRANSCRIPTION_TIMEOUT_MIN} s`)
            .max(TRANSCRIPTION_TIMEOUT_MAX, `Máximo ${TRANSCRIPTION_TIMEOUT_MAX} s`),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallback({ ...value, variant: null, fallback: value.fallback ? { ...value.fallback, variant: null } : null }, ctx)
        if (value.fallback) checkTranscriptionModel(value.fallback, ctx, ["fallback", "model"])
        if (!value.enabled) return
        checkTranscriptionModel(value, ctx, ["model"])
    })

export type TranscriptionFeatureSettings = z.infer<typeof transcriptionFeatureSchema>

export const DEFAULT_TRANSCRIPTION_FEATURE: TranscriptionFeatureSettings = {
    enabled: false,
    provider: null,
    model: null,
    modo: "dedicado",
    fallback: null,
    timeoutSeconds: TRANSCRIPTION_TIMEOUT_DEFAULT,
}

/**
 * Uso "Leitura de documentos" (base de conhecimento do Agente Vendedor): lê PDF e imagem em lotes,
 * transcreve para Markdown e extrai as sugestões. Exige provedor que leia arquivos; o tempo-limite é
 * de cada lote. Mesmo schema na tela e na API.
 */
export const knowledgeReadingFeatureSchema = z
    .object({
        ...modelFields,
        timeoutSeconds: z
            .number({ error: "Informe um número" })
            .int("Use um número inteiro")
            .min(KNOWLEDGE_READING_TIMEOUT_MIN, `Mínimo ${KNOWLEDGE_READING_TIMEOUT_MIN} s`)
            .max(KNOWLEDGE_READING_TIMEOUT_MAX, `Máximo ${KNOWLEDGE_READING_TIMEOUT_MAX} s`),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        if (value.provider && !getAiProvider(value.provider).supportsFiles) ctx.addIssue({ code: "custom", path: ["provider"], message: `${getAiProvider(value.provider).name} não lê PDF nem imagem` })
        checkFallback(value, ctx, { needsFiles: true })
    })

export type KnowledgeReadingFeatureSettings = z.infer<typeof knowledgeReadingFeatureSchema>

export const DEFAULT_KNOWLEDGE_READING_FEATURE: KnowledgeReadingFeatureSettings = {
    enabled: false,
    provider: null,
    model: null,
    variant: null,
    temperature: null,
    maxOutputTokens: null,
    instructions: DEFAULT_KNOWLEDGE_READING_INSTRUCTIONS,
    fallback: null,
    timeoutSeconds: KNOWLEDGE_READING_TIMEOUT_DEFAULT,
}

/** Fallback salvo → escolha executável (`null` sem fallback ou incompleto). */
export function fallbackChoice(fallback: { provider: AiProviderId | null; model: string | null; variant?: string | null } | null | undefined): AiModelChoice | null {
    if (!fallback?.provider || !fallback.model) return null
    return { provider: fallback.provider, model: fallback.model, variant: fallback.variant ?? null }
}

/** Memória (global, da empresa ou do contato), gravada no Engramind como escrita (o título vem do Redator). */
export const MEMORY_TEXT_MAX = 2000
export const memoryInputSchema = z.object({
    texto: z.string().trim().min(3, "Escreva a memória").max(MEMORY_TEXT_MAX, "Até 2.000 caracteres"),
})
export type MemoryInput = z.infer<typeof memoryInputSchema>
