import { z } from "zod"
import { loadAgentSettings, persistAgentSettings } from "@nandobfer/integracoes/ia/agents/server"
import { DomainError } from "@/lib/auth/company-route"
import { isAiProviderConfigured } from "@/lib/ai/catalog"
import { getAiProvider, transcriptionModesOf, type AiProviderId, type AiTranscriptionMode } from "@/lib/ai/providers"
import { iaReady } from "@/lib/ai/runtime"
import { loggerFor } from "@/lib/logger"
import { ASSISTANT_APPEARANCE_CHANNEL } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { runAfterResponse } from "@/lib/after-response"
import { normalizeAssistantAvatar } from "@/features/assistant/avatar"
import { ASSISTANT_APPEARANCE_UPDATED_EVENT } from "@/features/assistant/constants"
import { normalizeRetiredAssistantTools } from "@/features/assistant/retired-tools"
import { AI_FEATURE_LABELS, CLASSIFICADOR_AI_FEATURES, CLASSIFICADOR_GLOBAL_OFF_REASON, type AiFeatureId } from "../constants"
import {
    assistantFeatureSchema,
    DEFAULT_ASSISTANT_FEATURE,
    DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE,
    DEFAULT_CLASSIFICADOR_FEATURE,
    DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE,
    DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE,
    DEFAULT_KNOWLEDGE_READING_FEATURE,
    DEFAULT_SALES_AGENT_FEATURE,
    DEFAULT_SUMMARY_FEATURE,
    DEFAULT_TRANSCRIPTION_FEATURE,
    classificadorAffinitiesFeatureSchema,
    classificadorFeatureSchema,
    classificadorTextFeatureSchema,
    knowledgeReadingFeatureSchema,
    salesAgentFeatureSchema,
    summaryFeatureSchema,
    transcriptionFeatureSchema,
    withFallbackList,
    DEFAULT_GARIMPEIRO_FEATURE,
    garimpeiroFeatureSchema,
} from "../schemas"
import { GARIMPEIRO_GLOBAL_OFF_REASON } from "@/features/garimpeiro/constants"
import type { AiFeatureAvailability, AiFeatureDto, AiFeatureSettingsOf } from "../types"
import type { AssistantFeatureSettings, GarimpeiroFeatureSettings, SalesAgentFeatureSettings } from "../schemas"

/**
 * Configuração dos usos de IA (SOMENTE servidor): leitura com o padrão quando não há documento
 * (ou o salvo ficou inválido), gravação auditada e evento em tempo real.
 *
 * Desde a ZC-75 a leitura e a gravação são as do core de agentes da biblioteca (`loadAgentSettings` e
 * `persistAgentSettings`, no mesmo `ai_feature_settings` e com as mesmas chaves): a gravação audita (`FeatureIA`) e
 * avisa as telas (`ai-feature-updated`, nos canais das duas integrações de IA). Ficam no CRM o schema e o padrão de
 * cada uso, a conversão do que foi salvo antes (lista de reservas, avatar), as conferências de cada uso e os efeitos
 * depois de gravar.
 */

interface FeatureDef<T> {
    schema: z.ZodType<T>
    defaults: T
    /** O uso exige provedor que execute as ferramentas do CRM. */
    needsTools: boolean
    /** O uso exige provedor que transcreva áudio. */
    needsTranscription?: boolean
    /** O uso exige provedor que leia PDF e imagem. */
    needsFiles?: boolean
    /** Interruptor sem provedor nem modelo (ex.: Agente Classificador global). */
    switchOnly?: boolean
}

const FEATURES: { [F in AiFeatureId]: FeatureDef<AiFeatureSettingsOf<F>> } = {
    "sales-agent": { schema: salesAgentFeatureSchema, defaults: DEFAULT_SALES_AGENT_FEATURE, needsTools: true },
    summary: { schema: summaryFeatureSchema, defaults: DEFAULT_SUMMARY_FEATURE, needsTools: false },
    transcription: { schema: transcriptionFeatureSchema, defaults: DEFAULT_TRANSCRIPTION_FEATURE, needsTools: false, needsTranscription: true },
    "knowledge-reading": { schema: knowledgeReadingFeatureSchema, defaults: DEFAULT_KNOWLEDGE_READING_FEATURE, needsTools: false, needsFiles: true },
    classificador: { schema: classificadorFeatureSchema, defaults: DEFAULT_CLASSIFICADOR_FEATURE, needsTools: false, switchOnly: true },
    "classificador-explanation": { schema: classificadorTextFeatureSchema, defaults: DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE, needsTools: false },
    "classificador-weights": { schema: classificadorTextFeatureSchema, defaults: DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE, needsTools: false },
    "classificador-affinities": { schema: classificadorAffinitiesFeatureSchema, defaults: DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE, needsTools: false },
    assistant: { schema: assistantFeatureSchema, defaults: DEFAULT_ASSISTANT_FEATURE, needsTools: true },
    garimpeiro: { schema: garimpeiroFeatureSchema, defaults: DEFAULT_GARIMPEIRO_FEATURE, needsTools: true },
}

type SettingsOf<F extends AiFeatureId> = AiFeatureSettingsOf<F>

/**
 * Preenche/completa o avatar do assistente antes de validar: um documento antigo ou parcial não pode derrubar
 * o resto da configuração do uso (o merge de cima troca o objeto inteiro). Nos demais usos, o valor passa como veio.
 */
function withAssistantAvatarDefaults(feature: AiFeatureId, value: unknown): unknown {
    if (feature !== "assistant" || !value || typeof value !== "object" || Array.isArray(value)) return value
    const record = value as Record<string, unknown>
    const withAvatar = { ...record, avatar: normalizeAssistantAvatar(record.avatar) }
    // Nomes de ferramentas aposentados (ZC-91), na leitura e na gravação: o trocado leva a política para o substituto.
    if (!Array.isArray(record.disabledTools) || !record.confirmationOverrides || typeof record.confirmationOverrides !== "object") return withAvatar
    return normalizeRetiredAssistantTools({ ...withAvatar, disabledTools: record.disabledTools.map(String), confirmationOverrides: record.confirmationOverrides as Record<string, boolean> })
}

const CACHE_MS = 15_000
const cache = new Map<AiFeatureId, { at: number; value: { settings: unknown; isDefault: boolean; updatedAt: Date | null } }>()

export function clearAiFeatureCache(): void {
    cache.clear()
}

/**
 * Schema da leitura entregue ao core de agentes: o salvo é convertido (lista de reservas, avatar) e validado pelo
 * schema do uso. O core junta o padrão com o salvo ANTES de validar; por isso o padrão que ele recebe não tem as
 * listas de reserva (`storedDefaults`): o `fallbacks: []` do padrão não pode apagar o antigo `fallback` salvo.
 */
function storedSchema<T>(feature: AiFeatureId, schema: z.ZodType<T>, onInvalid: (issues: number) => void): z.ZodType<T> {
    return z.unknown().transform((value, ctx) => {
        const parsed = schema.safeParse(withAssistantAvatarDefaults(feature, withFallbackList(value)))
        if (parsed.success) return parsed.data
        onInvalid(parsed.error.issues.length)
        ctx.addIssue({ code: "custom", message: "Configuração salva inválida" })
        return z.NEVER
    }) as unknown as z.ZodType<T>
}

function storedDefaults<T>(defaults: T): T {
    const rest = { ...(defaults as Record<string, unknown>) }
    delete rest.fallbacks
    return rest as T
}

export async function loadAiFeature<F extends AiFeatureId>(feature: F): Promise<{ settings: SettingsOf<F>; isDefault: boolean; updatedAt: Date | null }> {
    const hit = cache.get(feature)
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as { settings: SettingsOf<F>; isDefault: boolean; updatedAt: Date | null }
    const def = FEATURES[feature] as FeatureDef<SettingsOf<F>>
    await iaReady()
    // Campos novos entram com o padrão; documento corrompido cai no padrão (com log).
    const schema = storedSchema(feature, def.schema, (issues) => loggerFor({ module: "ai", feature }).warn({ issues }, "[ai] Configuração salva inválida; usando o padrão"))
    const loaded = await loadAgentSettings(feature, schema, storedDefaults(def.defaults))
    let value: { settings: SettingsOf<F>; isDefault: boolean; updatedAt: Date | null }
    if (!loaded.isDefault) value = { settings: loaded.settings, isDefault: false, updatedAt: loaded.updatedAt }
    // Sem documento (`updatedAt` nulo): o padrão do uso; a Leitura de documentos segue o Agente Atendente.
    else if (!loaded.updatedAt) value = { settings: feature === "knowledge-reading" ? ((await knowledgeReadingDefaults()) as SettingsOf<F>) : def.defaults, isDefault: true, updatedAt: null }
    else value = { settings: def.defaults, isDefault: true, updatedAt: loaded.updatedAt }
    cache.set(feature, { at: Date.now(), value })
    return value
}

/**
 * "Leitura de documentos" nunca salva: segue o provedor e o modelo do Agente Vendedor quando ele lê
 * arquivos (mesmo chaveiro, mesma conta), ligada junto com ele. Assim ninguém precisa configurar nada;
 * salvar a aba passa a valer a escolha própria.
 */
async function knowledgeReadingDefaults() {
    const agent = (await loadAiFeature("sales-agent")).settings
    if (!agent.provider || !agent.model || !getAiProvider(agent.provider).supportsFiles) return DEFAULT_KNOWLEDGE_READING_FEATURE
    return { ...DEFAULT_KNOWLEDGE_READING_FEATURE, enabled: agent.enabled, provider: agent.provider, model: agent.model, variant: agent.variant }
}

type FeatureChoice = { provider?: AiProviderId | null; model?: string | null; modo?: AiTranscriptionMode }

/**
 * O uso pode rodar agora? (ligado, provedor configurado, modelo escolhido, ferramentas quando exigidas).
 * Com o principal indisponível, um fallback utilizável da lista mantém o uso disponível (o motivo do principal
 * continua informado).
 */
export async function availabilityOf(feature: AiFeatureId, settings: FeatureChoice & { enabled: boolean; fallbacks?: readonly FeatureChoice[] | null }): Promise<AiFeatureAvailability> {
    const label = AI_FEATURE_LABELS[feature]
    if (FEATURES[feature].switchOnly) return settings.enabled ? { available: true, reason: null } : { available: false, reason: CLASSIFICADOR_GLOBAL_OFF_REASON }
    // Subagentes do Classificador: o interruptor global vem antes do próprio uso.
    if ((CLASSIFICADOR_AI_FEATURES as readonly AiFeatureId[]).includes(feature) && !(await isClassificadorGlobalOn())) return { available: false, reason: CLASSIFICADOR_GLOBAL_OFF_REASON }
    if (!settings.enabled) return { available: false, reason: feature === "garimpeiro" ? GARIMPEIRO_GLOBAL_OFF_REASON : `O uso "${label}" está desligado em Integrações › Agentes` }
    const primary = await choiceAvailability(feature, settings)
    if (primary.available) return primary
    for (const item of settings.fallbacks ?? []) {
        if (!item.provider || !item.model) continue
        if ((await choiceAvailability(feature, item)).available) return { available: true, reason: `${primary.reason} (usando o provedor de reserva)` }
    }
    return primary
}

async function choiceAvailability(feature: AiFeatureId, settings: FeatureChoice): Promise<AiFeatureAvailability> {
    const label = AI_FEATURE_LABELS[feature]
    if (!settings.provider || !settings.model) return { available: false, reason: `Escolha o provedor e o modelo do uso "${label}"` }
    const provider = getAiProvider(settings.provider)
    if (FEATURES[feature].needsTranscription) {
        const modes = transcriptionModesOf(provider)
        if (modes.length === 0) return { available: false, reason: `${provider.name} não transcreve áudio: escolha outro provedor` }
        if (!modes.includes(settings.modo ?? "dedicado")) return { available: false, reason: `${provider.name} não ouve áudio: escolha um modelo de transcrição` }
    }
    if (FEATURES[feature].needsTools && !provider.supportsTools) return { available: false, reason: `${provider.name} não executa as ferramentas do CRM: escolha outro provedor` }
    if (FEATURES[feature].needsFiles && !provider.supportsFiles) return { available: false, reason: `${provider.name} não lê PDF nem imagem: escolha outro provedor` }
    if (!(await isAiProviderConfigured(settings.provider))) return { available: false, reason: `${provider.name} não está configurado` }
    return { available: true, reason: null }
}

/** Schema de gravação de um uso de IA (o mesmo na tela e na API). Todo uso de `AI_FEATURE_IDS` tem o seu. */
export function aiFeatureSchema<F extends AiFeatureId>(feature: F): z.ZodType<SettingsOf<F>> {
    return (FEATURES[feature] as FeatureDef<SettingsOf<F>>).schema
}

/** Interruptor global do Agente Classificador (uso `classificador`). */
export async function isClassificadorGlobalOn(): Promise<boolean> {
    return (await loadAiFeature("classificador")).settings.enabled === true
}

/** Interruptor global do Agente Garimpeiro (uso `garimpeiro`, ZC-50). */
export async function isGarimpeiroGlobalOn(): Promise<boolean> {
    return (await loadAiFeature("garimpeiro")).settings.enabled === true
}

export async function getAiFeature<F extends AiFeatureId>(feature: F): Promise<AiFeatureDto<SettingsOf<F>>> {
    const { settings, isDefault, updatedAt } = await loadAiFeature(feature)
    return { settings, isDefault, availability: await availabilityOf(feature, settings), updatedAt: updatedAt ? updatedAt.toISOString() : null }
}

/** Ligar as decisões com o JEV exige o provedor JEV configurado (409 com a ação em pt-BR). */
async function assertJevReady(next: { jev: { enabled: boolean } }, before: { jev?: { enabled: boolean } }, what = "as decisões com o JEV"): Promise<void> {
    if (!next.jev.enabled || before.jev?.enabled) return
    if (!(await isAiProviderConfigured("jev"))) throw new DomainError(409, `Configure o JEV em Integrações › Provedores de IA antes de ligar ${what}`, "JEV_NOT_CONFIGURED")
}

/**
 * Ligar o Agente Garimpeiro exige ao menos um motor da lista (principal + reservas, ZC-85) que possa funcionar; sem
 * nenhum, 409 apontando o motor a configurar. O Nativo não depende de integração.
 */
async function assertSearchEngineReady(next: GarimpeiroFeatureSettings): Promise<void> {
    if (!next.enabled) return
    const [{ searchEngineList }, { searchEnginesReadiness }] = await Promise.all([import("@/lib/web-search/registry"), import("@/lib/web-search/readiness")])
    const readiness = await searchEnginesReadiness(searchEngineList(next))
    if (readiness.algumPronto) return
    const labels = readiness.faltando.map((item) => item.label).join(", ")
    throw new DomainError(409, `Configure a chave do ${labels} em Integrações antes de ligar o Agente Garimpeiro`, "SEARCH_ENGINE_NOT_CONFIGURED")
}

export async function saveAiFeature<F extends AiFeatureId>(feature: F, input: SettingsOf<F>, actor: { userId: string; authId?: string }): Promise<AiFeatureDto<SettingsOf<F>>> {
    const def = FEATURES[feature] as FeatureDef<SettingsOf<F>>
    const next = def.schema.parse(withAssistantAvatarDefaults(feature, withFallbackList(input)))
    const before = await loadAiFeature(feature)
    if (feature === "sales-agent") await assertJevReady(next as SalesAgentFeatureSettings, before.settings as SalesAgentFeatureSettings)
    if (feature === "garimpeiro") {
        await assertJevReady(next as GarimpeiroFeatureSettings, before.settings as GarimpeiroFeatureSettings, "a pontuação com o JEV")
        await assertSearchEngineReady(next as GarimpeiroFeatureSettings)
    }
    if (feature === "assistant") {
        // Import dinâmico: o catálogo do assistente alcança o registro de ferramentas do MCP (evita ciclo de módulos).
        const { assertKnownAssistantTools } = await import("@/features/assistant/server/tool-catalog")
        // Os nomes aposentados (ZC-91) já foram trocados acima (`withAssistantAvatarDefaults`): salvar continua funcionando.
        assertKnownAssistantTools(next as AssistantFeatureSettings)
    }
    if (feature === "classificador-affinities") {
        const provider = (next as { enabled: boolean; provider: AiProviderId | null }).provider
        if ((next as { enabled: boolean }).enabled && provider === "jev" && !(await isAiProviderConfigured("jev"))) {
            throw new DomainError(409, "Configure o JEV em Integrações › Provedores de IA antes de usá-lo nos produtos afins", "JEV_NOT_CONFIGURED")
        }
    }
    // Grava no mesmo documento, audita (`FeatureIA`; "criar" só quando não havia documento) e avisa as telas.
    await persistAgentSettings(feature, next, actor.userId, { isDefault: before.isDefault && !before.updatedAt, settings: before.settings })
    cache.delete(feature)
    // A Leitura de documentos sem configuração própria segue o Agente Vendedor.
    if (feature === "sales-agent") cache.delete("knowledge-reading")
    if (feature === "assistant") {
        const beforeAssistant = before.settings as AssistantFeatureSettings
        const nextAssistant = next as AssistantFeatureSettings
        // Avatar das respostas: qualquer sessão com o chat aberto relê o status (canal global, sem dado de empresa).
        if (JSON.stringify(normalizeAssistantAvatar(beforeAssistant.avatar)) !== JSON.stringify(normalizeAssistantAvatar(nextAssistant.avatar)))
            await publishToChannels([ASSISTANT_APPEARANCE_CHANNEL], ASSISTANT_APPEARANCE_UPDATED_EVENT, {})
        const name = nextAssistant.displayName
        // O nome de exibição acompanha o agente no Engramind (o slug nunca muda); falha só vai para o log e a
        // próxima configuração automática reaplica.
        if (name !== beforeAssistant.displayName)
            runAfterResponse("assistant-agent-name", async () => {
                const { syncAssistantAgentName } = await import("@/features/engramind/server/bootstrap")
                await syncAssistantAgentName(name)
            })
    }
    if (feature === "classificador") {
        const was = (before.settings as { enabled: boolean }).enabled
        const now = (next as { enabled: boolean }).enabled
        // Import dinâmico: o Classificador lê esta configuração (evita ciclo de módulos).
        if (was !== now)
            runAfterResponse("classificador-global", async () => {
                const { onClassificadorGlobalChanged } = await import("@/features/classificador/services/global-switch")
                await onClassificadorGlobalChanged(now)
            })
    }
    if (feature === "garimpeiro" && (before.settings as { enabled: boolean }).enabled !== (next as { enabled: boolean }).enabled) {
        // Import dinâmico: o Garimpeiro lê esta configuração (evita ciclo de módulos).
        runAfterResponse("garimpeiro-global", async () => {
            const { onGarimpeiroGlobalChanged } = await import("@/features/garimpeiro/services/global-switch")
            await onGarimpeiroGlobalChanged()
        })
    }
    return getAiFeature(feature)
}
