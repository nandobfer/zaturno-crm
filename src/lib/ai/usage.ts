import { dbConnect } from "@/lib/db"
import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { getAiProvider, isAiProviderId } from "./providers"
import { AI_USAGE_RECORDED_EVENT, type AiUsageRecordedPayload } from "./usage-events"

/**
 * Registro de consumo de IA (`ai_usage_logs`) — SOMENTE servidor. Uma linha por chamada (geração
 * pela AI SDK ou decisão do JEV), sem o conteúdo enviado nem a resposta. Falha de registro só vira
 * log: nunca quebra o uso de IA. Depois de gravar, avisa a aba Consumo do provedor (Pusher).
 */

export interface AiUsageRecord {
    feature: string
    companyId?: string | null
    provider: string
    model: string
    /** Chave do chaveiro usada (`null`/ausente = chave do `.env` ou sem chave identificada). */
    apiKeyId?: string | null
    /** Tentativa feita pelo provedor de reserva (fallback) depois da falha do principal. */
    fallback?: boolean
    ok: boolean
    error: string | null
    durationMs: number
    usage?: { inputTokens?: number | null; outputTokens?: number | null; totalTokens?: number | null }
    /** Custo cobrado (USD) informado pelo provedor (Vercel AI Gateway); `null`/ausente = sem custo informado. */
    costUsd?: number | null
}

export async function recordAiUsage(input: AiUsageRecord): Promise<void> {
    try {
        await dbConnect()
        const inputTokens = input.usage?.inputTokens ?? null
        const outputTokens = input.usage?.outputTokens ?? null
        const totalTokens = input.usage?.totalTokens ?? (inputTokens !== null || outputTokens !== null ? (inputTokens ?? 0) + (outputTokens ?? 0) : null)
        await AiUsageLog.create({
            feature: input.feature,
            companyId: input.companyId ?? null,
            provider: input.provider,
            model: input.model,
            apiKeyId: input.apiKeyId ?? null,
            fallback: input.fallback === true,
            ok: input.ok,
            error: input.error,
            inputTokens,
            outputTokens,
            totalTokens,
            costUsd: typeof input.costUsd === "number" && Number.isFinite(input.costUsd) ? input.costUsd : null,
            durationMs: input.durationMs,
        })
        // Aba Consumo do provedor: canal privado GLOBAL da integração, só com o provedor (sem empresa).
        if (isAiProviderId(input.provider)) {
            const payload: AiUsageRecordedPayload = { provider: input.provider }
            await publishToChannels([integrationChannel(getAiProvider(input.provider).integrationId)], AI_USAGE_RECORDED_EVENT, { ...payload })
        }
    } catch (error) {
        loggerFor({ module: "ai", ...(input.companyId ? { companyId: input.companyId } : {}) }).warn({ err: error instanceof Error ? error.message : error }, "[ai] Falha ao registrar consumo")
    }
}
