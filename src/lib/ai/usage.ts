import { dbConnect } from "@/lib/db"
import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import type { AiConsumptionInput } from "@nandobfer/integracoes/modules/integrations/ia/ai/consumption"
import type { AiBilling } from "@nandobfer/integracoes/modules/integrations/ia/ai/provider-cost"
import type { ListCost, TokenDetails } from "./pricing/types"
import { getAiProvider, isAiProviderId } from "./providers"
import { iaReady } from "./runtime"
import { AI_USAGE_RECORDED_EVENT, type AiUsageRecordedPayload } from "./usage-events"

/**
 * Registro de consumo de IA (`ai_usage_logs`) — SOMENTE servidor. Uma linha por chamada (geração
 * pela AI SDK, transcrição ou decisão do JEV), sem o conteúdo enviado nem a resposta. Falha de registro só vira
 * log: nunca quebra o uso de IA. Depois de gravar, avisa a aba Consumo do provedor e o painel de custos (Pusher).
 *
 * Desde a ZC-63 grava também o custo de tabela (`listCost`, com a origem e o preço congelado), os tokens separados e
 * o custo informado pelo OpenCode Go (`billing`). Chamada com falha e sem tokens não tem custo (`listCost: null`):
 * o provedor não cobra a requisição recusada e ela não entra nos totais parciais.
 *
 * Desde a ZC-75 a chamada bem-sucedida também vai para o consumo do módulo `/ia` da biblioteca (`ai_consumption_logs`,
 * aba Consumo de cada provedor em "Provedores de IA"), com a mesma identidade (`zaturno-usage:<id do registro>`, a do
 * histórico copiado pela migração `ai-consumption-backfill`): o `ai_usage_logs` continua sendo a fonte dos custos por
 * agente e por empresa, e o `ai_consumption_logs`, a da aba Consumo. O JEV fica só no `ai_usage_logs`, que é onde a
 * aba Consumo dele lê.
 */

/** Identidade do registro no consumo da biblioteca (a mesma da migração do histórico). */
export const consumptionKeyOf = (usageLogId: string) => `zaturno-usage:${usageLogId}`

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
    /** Custo cobrado (USD) informado pelo provedor (Vercel AI Gateway, OpenCode Go); `null`/ausente = sem custo informado. */
    costUsd?: number | null
    /** Início da chamada (janela de pico do DeepSeek). */
    startedAt?: Date | null
    tokenDetails?: TokenDetails | null
    /** Custo de tabela; ausente = não calculado (o histórico recebe a estimativa na primeira leitura). */
    listCost?: ListCost | null
    billing?: AiBilling | null
    /** Referência do turno que gerou a chamada (ZC-91: id da resposta do assistente), para casar consumo e turno. */
    turnRef?: string | null
}

const finiteOrNull = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null)

export async function recordAiUsage(input: AiUsageRecord): Promise<void> {
    try {
        await dbConnect()
        const inputTokens = input.usage?.inputTokens ?? null
        const outputTokens = input.usage?.outputTokens ?? null
        const totalTokens = input.usage?.totalTokens ?? (inputTokens !== null || outputTokens !== null ? (inputTokens ?? 0) + (outputTokens ?? 0) : null)
        // Falha sem tokens: sem custo (nem "sem preço"); a estimativa do histórico também a ignora.
        const noCost = !input.ok && inputTokens === null && outputTokens === null
        const log = await AiUsageLog.create({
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
            costUsd: finiteOrNull(input.costUsd),
            durationMs: input.durationMs,
            startedAt: input.startedAt ?? null,
            tokenDetails: input.tokenDetails ?? null,
            billing: input.billing ?? null,
            turnRef: input.turnRef ?? null,
            ...(noCost ? { listCost: null } : input.listCost !== undefined ? { listCost: input.listCost } : {}),
        })
        // Canal privado GLOBAL da integração do provedor (aba Consumo) e o da IA (painel de custos), só com o provedor.
        if (isAiProviderId(input.provider)) {
            const payload: AiUsageRecordedPayload = { provider: input.provider }
            await publishToChannels([integrationChannel(getAiProvider(input.provider).integrationId), integrationChannel("ai")], AI_USAGE_RECORDED_EVENT, { ...payload })
        }
        if (input.ok && input.provider !== "jev") await recordLibConsumption(String(log._id), input, { inputTokens, outputTokens, totalTokens })
    } catch (error) {
        loggerFor({ module: "ai", ...(input.companyId ? { companyId: input.companyId } : {}) }).warn({ err: error instanceof Error ? error.message : error }, "[ai] Falha ao registrar consumo")
    }
}

/** Cópia da chamada no consumo da biblioteca (aba Consumo dos provedores). Nunca lança. */
async function recordLibConsumption(usageLogId: string, input: AiUsageRecord, tokens: { inputTokens: number | null; outputTokens: number | null; totalTokens: number | null }): Promise<void> {
    try {
        await iaReady()
        const { recordAiConsumption } = await import("@nandobfer/integracoes/modules/integrations/ia/ai/consumption")
        await recordAiConsumption({
            dedupKey: consumptionKeyOf(usageLogId),
            provider: input.provider,
            origin: input.feature,
            subject: input.companyId ?? null,
            model: input.model,
            ...tokens,
            costUsd: finiteOrNull(input.costUsd),
            apiKeyId: input.apiKeyId ?? null,
            billing: input.billing ?? null,
            tokenDetails: input.tokenDetails ?? null,
            // Mesmo formato do custo de tabela (ZC-63 é o porte da OPE-203 da biblioteca).
            listCost: (input.listCost ?? null) as AiConsumptionInput["listCost"],
        })
    } catch (error) {
        loggerFor({ module: "ai", ...(input.companyId ? { companyId: input.companyId } : {}) }).warn({ err: error instanceof Error ? error.message : error }, "[ai] Falha ao copiar o consumo para a aba Consumo do provedor")
    }
}
