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
    DEFAULT_ROBOT_INSTRUCTIONS,
    DEFAULT_SUMMARY_INSTRUCTIONS,
    ROBOT_CHECK_SOURCES,
    ROBOT_INSTRUCTIONS_MAX,
    SALES_AGENT_GROUPING_DEFAULT,
    SALES_AGENT_MESSAGE_MAX_DEFAULT,
    SALES_AGENT_SIMULATOR_LOG_DAYS_DEFAULT,
    SALES_AGENT_SIMULATOR_LOG_DAYS_MAX,
    SALES_AGENT_SIMULATOR_LOG_DAYS_MIN,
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
import { ASSISTANT_DEFAULT_FAB_COLOR, ASSISTANT_DEFAULT_NAME, ASSISTANT_DEFAULT_TOOL_LOADING, ASSISTANT_FAB_COLORS, ASSISTANT_NAME_MAX, ASSISTANT_TOOL_LOADING_MODES, ASSISTANT_TITLE_INSTRUCTIONS_MAX, DEFAULT_ASSISTANT_INSTRUCTIONS, DEFAULT_ASSISTANT_TITLE_INSTRUCTIONS } from "@/features/assistant/constants"
import { DEFAULT_SEARCH_ENGINE, SEARCH_ENGINE_IDS } from "@/lib/web-search/registry"
import {
    CLIENT_DATA_FIELDS,
    DATA_ITEM_LABEL_MAX,
    DEFAULT_GARIMPEIRO_INSTRUCTIONS,
    DEFAULT_OPTIONAL_DATA,
    DEFAULT_REQUIRED_DATA,
    GARIMPEIRO_TIMEOUT_DEFAULT,
    GARIMPEIRO_TIMEOUT_MAX,
    GARIMPEIRO_TIMEOUT_MIN,
} from "@/features/garimpeiro/constants"
import {
    ASSISTANT_AVATAR_BACKGROUNDS,
    ASSISTANT_AVATAR_FIELD_LABELS,
    ASSISTANT_AVATAR_LIMITS,
    ASSISTANT_AVATAR_RINGS,
    DEFAULT_ASSISTANT_AVATAR,
    type AssistantAvatarSettings,
} from "@/features/assistant/avatar"

/**
 * Lista ORDENADA (sem limite) de provedores/modelos de reserva (fallbacks) de um seletor: quando o
 * principal falha no provedor, o 1º item é tentado; se falhar, o 2º, e assim até a lista acabar.
 * Nasce vazia. Cada item adicionado na tela nasce vazio e exige provedor e modelo.
 */
/**
 * Provedor customizado (OpenAI compatible) criado em "Provedores de IA" (`custom-<slug>`, ZC-75): aceito nos seletores
 * de provedor de texto. Removido depois, o valor salvo continua e a tela mostra "Provedor removido".
 */
export const customAiProviderSchema = z.templateLiteral(["custom-", z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/)])

/** Provedores fixos da lista e, nos de texto, os customizados. */
function providerSchema<const P extends readonly [string, ...string[]]>(providers: P, error: string, acceptsCustom: boolean) {
    return acceptsCustom ? z.union([z.enum(providers), customAiProviderSchema], { error }) : z.enum(providers, { error })
}

/** `custom`: a lista aceita também os provedores customizados (seletores de texto; o JEV e a transcrição, não). */
export function fallbackItemSchema<const P extends readonly [string, ...string[]]>(providers: P, custom = false) {
    return z.object({
        provider: providerSchema(providers, "Escolha o provedor de reserva", custom).nullable(),
        model: z.string().trim().max(200).nullable(),
        variant: z.string().trim().max(50).nullable(),
    })
}

export function fallbackListSchema<const P extends readonly [string, ...string[]]>(providers: P, custom = false) {
    return z.array(fallbackItemSchema(providers, custom))
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value)

/** Lista de fallbacks a partir do salvo: `fallbacks` (lista) vale; senão o antigo `fallback` (objeto → um item; `null`/ausente → vazia). */
export function legacyFallbackList(record: Record<string, unknown>): unknown {
    if (record.fallbacks !== undefined && record.fallbacks !== null) return record.fallbacks
    return isRecord(record.fallback) ? [record.fallback] : []
}

function toFallbackList(record: Record<string, unknown>): Record<string, unknown> {
    const rest = { ...record }
    delete rest.fallback
    return { ...rest, fallbacks: legacyFallbackList(record) }
}

/**
 * Configuração salva (ou enviada) antes da lista de fallbacks: o antigo `fallback` vira a lista
 * (`{...}` → `[{...}]`; `null` ou ausente → `[]`), no uso e nas Decisões com o JEV. Nada se perde; o
 * resto passa pelo schema como veio.
 */
export function withFallbackList<T>(value: T): T {
    if (!isRecord(value)) return value
    const jev = isRecord(value.jev) ? { jev: toFallbackList(value.jev) } : {}
    return { ...toFallbackList(value), ...jev } as T
}

export type AiFallbackItem = { provider: AiProviderId | null; model: string | null; variant: string | null }

/** Campos comuns de um uso de IA: provedor (só os que geram texto), modelo, amostragem e fallback. */
const modelFields = {
    enabled: z.boolean(),
    provider: providerSchema(AI_TEXT_PROVIDER_IDS, "Escolha um provedor que gere texto", true).nullable(),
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
    fallbacks: fallbackListSchema(AI_TEXT_PROVIDER_IDS, true),
}

function requireModelWhenEnabled(value: { enabled: boolean; provider: string | null; model: string | null }, ctx: z.RefinementCtx) {
    if (!value.enabled) return
    if (!value.provider) ctx.addIssue({ code: "custom", path: ["provider"], message: "Selecione o provedor" })
    if (!value.model) ctx.addIssue({ code: "custom", path: ["model"], message: "Selecione o modelo" })
}

const sameChoice = (a: { provider: string | null; model: string | null; variant?: string | null }, b: { provider: string | null; model: string | null; variant?: string | null }) =>
    a.provider === b.provider && a.model === b.model && (a.variant ?? null) === (b.variant ?? null)

/**
 * Regras de cada fallback da lista: exige provedor e modelo; não repete o principal nem outro item;
 * e o provedor precisa atender o que o uso exige (ferramentas do CRM no Agente Vendedor, arquivos na
 * Leitura de documentos). Os erros saem no índice do item (`fallbacks.{i}.provider`/`.model`).
 */
function checkFallbacks(
    value: { provider: string | null; model: string | null; variant?: string | null; fallbacks: readonly { provider: AiProviderId | null; model: string | null; variant?: string | null }[] },
    ctx: z.RefinementCtx,
    options: { needsTools?: boolean; needsFiles?: boolean } = {},
) {
    value.fallbacks.forEach((item, index) => {
        const path = (field: string) => ["fallbacks", index, field]
        if (!item.provider) ctx.addIssue({ code: "custom", path: path("provider"), message: "Selecione o provedor de reserva" })
        if (!item.model) ctx.addIssue({ code: "custom", path: path("model"), message: "Selecione o modelo de reserva" })
        if (!item.provider || !item.model) return
        const provider = getAiProvider(item.provider)
        if (options.needsTools && !provider.supportsTools) ctx.addIssue({ code: "custom", path: path("provider"), message: `${provider.name} não executa as ferramentas do CRM` })
        if (options.needsFiles && !provider.supportsFiles) ctx.addIssue({ code: "custom", path: path("provider"), message: `${provider.name} não lê PDF nem imagem` })
        if (sameChoice(item, value)) ctx.addIssue({ code: "custom", path: path("model"), message: "Igual ao provedor e modelo principais" })
        else if (value.fallbacks.slice(0, index).some((other) => sameChoice(other, item))) ctx.addIssue({ code: "custom", path: path("model"), message: "Repetido na lista de fallbacks" })
    })
}

/** Decisões com o JEV: o agente consulta o JEV (ferramenta livre + pontos fixos) e segue a resposta. */
export const jevDecisionSchema = z
    .object({
        enabled: z.boolean(),
        model: z.string().trim().max(200).nullable(),
        /** Outros modelos do JEV, tentados em ordem quando o anterior falha. */
        fallbacks: fallbackListSchema(["jev"] as const),
    })
    .superRefine((value, ctx) => {
        if (value.enabled && !value.model) ctx.addIssue({ code: "custom", path: ["model"], message: "Selecione o modelo do JEV" })
        checkFallbacks({ provider: "jev", model: value.model, variant: null, fallbacks: value.fallbacks }, ctx)
    })

export type JevDecisionSettings = z.infer<typeof jevDecisionSchema>

export const DEFAULT_JEV_DECISION: JevDecisionSettings = { enabled: false, model: null, fallbacks: [] }

/**
 * Pergunta "é robô?" do Agente Atendente (ZC-69): quem confere e a instrução. `jev` usa o modelo e as reservas do card
 * "Decisões com o JEV" (padrão, D6 em 27/11/2026); `agente` usa o provedor do agente; `provedor` exige provedor e modelo.
 */
export const robotCheckSchema = z
    .object({
        fonte: z.enum(ROBOT_CHECK_SOURCES),
        provider: providerSchema(AI_TEXT_PROVIDER_IDS, "Escolha um provedor que gere texto", true).nullable(),
        model: z.string().trim().max(200).nullable(),
        variant: z.string().trim().max(50).nullable(),
        instructions: z.string().trim().min(1, "Informe a instrução").max(ROBOT_INSTRUCTIONS_MAX, "Até 2.000 caracteres"),
    })
    .superRefine((value, ctx) => {
        if (value.fonte !== "provedor") return
        if (!value.provider) ctx.addIssue({ code: "custom", path: ["provider"], message: "Selecione o provedor" })
        if (!value.model) ctx.addIssue({ code: "custom", path: ["model"], message: "Selecione o modelo" })
    })

export type RobotCheckSettings = z.infer<typeof robotCheckSchema>

export const DEFAULT_ROBOT_CHECK: RobotCheckSettings = { fonte: "jev", provider: null, model: null, variant: null, instructions: DEFAULT_ROBOT_INSTRUCTIONS }

/** Uso "Agente Vendedor" — mesmo schema na tela e na API. */
export const salesAgentFeatureSchema = z
    .object({
        ...modelFields,
        timeoutSeconds: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(10, "Mínimo 10 s").max(60, "Máximo 60 s"),
        groupingSeconds: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(0, "Mínimo 0 s").max(20, "Máximo 20 s"),
        maxMessageLength: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(200, "Mínimo 200").max(1000, "Máximo 1.000"),
        jev: jevDecisionSchema,
        // Documento salvo antes da ZC-69 recebe o padrão pelo merge do `loadAiFeature`.
        robo: robotCheckSchema,
        // ZC-70: retenção dos logs do Simulador (dias); documento salvo antes recebe o padrão (7) pelo mesmo merge.
        simulatorLogDays: z
            .number({ error: "Informe um número" })
            .int("Use um número inteiro")
            .min(SALES_AGENT_SIMULATOR_LOG_DAYS_MIN, `Mínimo ${SALES_AGENT_SIMULATOR_LOG_DAYS_MIN} dia`)
            .max(SALES_AGENT_SIMULATOR_LOG_DAYS_MAX, `Máximo ${SALES_AGENT_SIMULATOR_LOG_DAYS_MAX} dias`),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallbacks(value, ctx, { needsTools: true })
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
    fallbacks: [],
    timeoutSeconds: SALES_AGENT_TIMEOUT_DEFAULT,
    groupingSeconds: SALES_AGENT_GROUPING_DEFAULT,
    maxMessageLength: SALES_AGENT_MESSAGE_MAX_DEFAULT,
    jev: DEFAULT_JEV_DECISION,
    robo: DEFAULT_ROBOT_CHECK,
    simulatorLogDays: SALES_AGENT_SIMULATOR_LOG_DAYS_DEFAULT,
}

/** Modelo do subagente de título do Agente Assistente (`provider: null` = usa o principal). */
export const assistantTitleModelSchema = z.object({
    provider: providerSchema(AI_TEXT_PROVIDER_IDS, "Escolha um provedor que gere texto", true).nullable(),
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
        /** Entrega das ferramentas ao modelo (ZC-88): `dynamic` (núcleo + busca sob demanda) ou `full` (catálogo inteiro). */
        toolLoading: z.enum(ASSISTANT_TOOL_LOADING_MODES, { error: "Escolha como entregar as ferramentas" }),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallbacks(value, ctx, { needsTools: true })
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
    fallbacks: [],
    displayName: ASSISTANT_DEFAULT_NAME,
    fabColor: ASSISTANT_DEFAULT_FAB_COLOR,
    avatar: DEFAULT_ASSISTANT_AVATAR,
    title: { provider: null, model: null, variant: null },
    titleInstructions: DEFAULT_ASSISTANT_TITLE_INSTRUCTIONS,
    disabledTools: [],
    confirmationOverrides: {},
    toolLoading: ASSISTANT_DEFAULT_TOOL_LOADING,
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
        checkFallbacks(value, ctx)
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
    fallbacks: [],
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
    checkFallbacks(value, ctx)
})
export type ClassificadorTextFeatureSettings = z.infer<typeof classificadorTextFeatureSchema>

const classificadorTextDefaults = (instructions: string): ClassificadorTextFeatureSettings => ({ enabled: false, provider: null, model: null, variant: null, temperature: null, maxOutputTokens: null, instructions, fallbacks: [] })
export const DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE = classificadorTextDefaults(DEFAULT_CLASSIFICADOR_EXPLANATION_INSTRUCTIONS)
export const DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE = classificadorTextDefaults(DEFAULT_CLASSIFICADOR_WEIGHTS_INSTRUCTIONS)

/**
 * Sugestão de produtos afins: provedor de texto OU o JEV (decisão estruturada). Com o JEV, o CRM monta
 * os pares candidatos pela compra conjunta e o JEV responde sim/não para cada par. Cada fallback pode
 * ser do outro tipo (texto ↔ JEV).
 */
export const classificadorAffinitiesFeatureSchema = z
    .object({
        ...modelFields,
        provider: providerSchema(AI_PROVIDER_IDS, "Escolha um provedor", true).nullable(),
        fallbacks: fallbackListSchema(AI_PROVIDER_IDS, true),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallbacks(value, ctx)
    })
export type ClassificadorAffinitiesFeatureSettings = z.infer<typeof classificadorAffinitiesFeatureSchema>
export const DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE: ClassificadorAffinitiesFeatureSettings = { ...classificadorTextDefaults(DEFAULT_CLASSIFICADOR_AFFINITIES_INSTRUCTIONS) }

/** Item das listas de dados obrigatórios e opcionais do Agente Garimpeiro (ZC-50). */
export const garimpeiroDataItemSchema = z.object({
    id: z.string().trim().min(1).max(60),
    rotulo: z.string().trim().min(1, "Informe o dado").max(DATA_ITEM_LABEL_MAX, `Até ${DATA_ITEM_LABEL_MAX} caracteres`),
    campo: z.enum(CLIENT_DATA_FIELDS).nullable(),
})

/**
 * Faixa do JEV em porcentagem inteira (ZC-66): até `nao` é "não", a partir de `sim` é "sim"; no meio, incerto (vale o
 * modelo de texto). Os dois limiares nunca se encontram.
 */
export const garimpeiroJevBandSchema = z
    .object({
        nao: z.number({ error: "Informe um número" }).int().min(1, "Mínimo 1%").max(98, "Máximo 98%"),
        sim: z.number({ error: "Informe um número" }).int().min(2, "Mínimo 2%").max(99, "Máximo 99%"),
    })
    .refine((value) => value.nao < value.sim, { path: ["sim"], message: "O \"sim\" precisa ficar acima do \"não\"" })
export type GarimpeiroJevBand = z.infer<typeof garimpeiroJevBandSchema>
export const DEFAULT_GARIMPEIRO_JEV_BAND: GarimpeiroJevBand = { nao: 30, sim: 70 }

/**
 * Agente Garimpeiro (ZC-50): `enabled` é o interruptor GLOBAL (desligado, nenhuma empresa garimpa). Provedor que executa
 * ferramentas, modelo, instruções, dados exigidos/opcionais, motor de busca e a pontuação com o JEV.
 */
export const garimpeiroFeatureSchema = z
    .object({
        ...modelFields,
        timeoutMinutes: z
            .number({ error: "Informe um número" })
            .int("Use um número inteiro")
            .min(GARIMPEIRO_TIMEOUT_MIN, `Mínimo ${GARIMPEIRO_TIMEOUT_MIN} min`)
            .max(GARIMPEIRO_TIMEOUT_MAX, `Máximo ${GARIMPEIRO_TIMEOUT_MAX} min`),
        dadosObrigatorios: z.array(garimpeiroDataItemSchema).min(1, "Informe ao menos um dado obrigatório"),
        dadosOpcionais: z.array(garimpeiroDataItemSchema),
        motorBusca: z.enum(SEARCH_ENGINE_IDS, { error: "Escolha o motor de busca" }),
        /** Motores de reserva, na ordem das tentativas (ZC-85); sem limite. */
        motoresReserva: z.array(z.enum(SEARCH_ENGINE_IDS, { error: "Escolha o motor de reserva" })),
        jev: jevDecisionSchema,
        /** Limiares do JEV por uso: critérios da empresa alvo e motivos de desqualificação (ZC-66). */
        jevLimiares: z.object({ criterios: garimpeiroJevBandSchema, motivos: garimpeiroJevBandSchema }),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallbacks(value, ctx, { needsTools: true })
        value.motoresReserva.forEach((motor, index) => {
            if (motor === value.motorBusca) ctx.addIssue({ code: "custom", path: ["motoresReserva", index], message: "Igual ao motor principal" })
            else if (value.motoresReserva.slice(0, index).includes(motor)) ctx.addIssue({ code: "custom", path: ["motoresReserva", index], message: "Repetido na lista de reservas" })
        })
        const all = [...value.dadosObrigatorios, ...value.dadosOpcionais]
        const seen = new Set<string>()
        all.forEach((item, index) => {
            const key = item.campo ?? `livre:${item.rotulo.toLowerCase()}`
            const list = index < value.dadosObrigatorios.length ? "dadosObrigatorios" : "dadosOpcionais"
            const at = index < value.dadosObrigatorios.length ? index : index - value.dadosObrigatorios.length
            if (seen.has(key)) ctx.addIssue({ code: "custom", path: [list, at, "rotulo"], message: "Dado repetido nas listas" })
            seen.add(key)
        })
    })
export type GarimpeiroFeatureSettings = z.infer<typeof garimpeiroFeatureSchema>
export const DEFAULT_GARIMPEIRO_FEATURE: GarimpeiroFeatureSettings = {
    enabled: false,
    provider: null,
    model: null,
    variant: null,
    temperature: null,
    maxOutputTokens: null,
    instructions: DEFAULT_GARIMPEIRO_INSTRUCTIONS,
    fallbacks: [],
    timeoutMinutes: GARIMPEIRO_TIMEOUT_DEFAULT,
    dadosObrigatorios: DEFAULT_REQUIRED_DATA,
    dadosOpcionais: DEFAULT_OPTIONAL_DATA,
    motorBusca: DEFAULT_SEARCH_ENGINE,
    motoresReserva: [],
    jev: DEFAULT_JEV_DECISION,
    jevLimiares: { criterios: DEFAULT_GARIMPEIRO_JEV_BAND, motivos: DEFAULT_GARIMPEIRO_JEV_BAND },
}

/** Fallback da transcrição: provedor que transcreve, modelo e o modo do próprio modelo escolhido. */
export const transcriptionFallbackSchema = z.object({
    provider: z.enum(AI_TRANSCRIPTION_PROVIDER_IDS, { error: "Escolha um provedor que transcreva áudio" }).nullable(),
    model: z.string().trim().max(200).nullable(),
    modo: z.enum(AI_TRANSCRIPTION_MODES, { error: "Escolha o modelo" }),
})

export const transcriptionFallbackListSchema = z.array(transcriptionFallbackSchema)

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
        fallbacks: transcriptionFallbackListSchema,
        timeoutSeconds: z
            .number({ error: "Informe um número" })
            .int("Use um número inteiro")
            .min(TRANSCRIPTION_TIMEOUT_MIN, `Mínimo ${TRANSCRIPTION_TIMEOUT_MIN} s`)
            .max(TRANSCRIPTION_TIMEOUT_MAX, `Máximo ${TRANSCRIPTION_TIMEOUT_MAX} s`),
    })
    .superRefine((value, ctx) => {
        requireModelWhenEnabled(value, ctx)
        checkFallbacks({ ...value, variant: null, fallbacks: value.fallbacks.map((item) => ({ ...item, variant: null })) }, ctx)
        value.fallbacks.forEach((item, index) => checkTranscriptionModel(item, ctx, ["fallbacks", index, "model"]))
        if (!value.enabled) return
        checkTranscriptionModel(value, ctx, ["model"])
    })

export type TranscriptionFeatureSettings = z.infer<typeof transcriptionFeatureSchema>

export const DEFAULT_TRANSCRIPTION_FEATURE: TranscriptionFeatureSettings = {
    enabled: false,
    provider: null,
    model: null,
    modo: "dedicado",
    fallbacks: [],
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
        checkFallbacks(value, ctx, { needsFiles: true })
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
    fallbacks: [],
    timeoutSeconds: KNOWLEDGE_READING_TIMEOUT_DEFAULT,
}

/** Lista salva → escolhas executáveis, na ordem (itens incompletos ficam de fora). */
export function fallbackChoices(fallbacks: readonly { provider: AiProviderId | null; model: string | null; variant?: string | null }[] | null | undefined): AiModelChoice[] {
    return (fallbacks ?? []).flatMap((item) => (item.provider && item.model ? [{ provider: item.provider, model: item.model, variant: item.variant ?? null }] : []))
}

/** Memória (global, da empresa ou do contato), gravada no Engramind como escrita (o título vem do Redator). */
export const MEMORY_TEXT_MAX = 2000
export const memoryInputSchema = z.object({
    texto: z.string().trim().min(3, "Escreva a memória").max(MEMORY_TEXT_MAX, "Até 2.000 caracteres"),
})
export type MemoryInput = z.infer<typeof memoryInputSchema>

/** Query da lista de memórias do agente na ficha: `?arquivadas=1` (ou `true`) devolve as arquivadas recentes. */
export const contactMemoryListQuerySchema = z.object({
    arquivadas: z
        .enum(["1", "0", "true", "false"], "Use 1 ou 0")
        .optional()
        .transform((value) => value === "1" || value === "true"),
})
