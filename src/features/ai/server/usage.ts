import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import { Company } from "@/lib/db/models/Company"
import { getAiProvider, type AiProviderId } from "@/lib/ai/providers"
import { loadStoredIntegration } from "@/lib/integrations/store"
import { JEV_INPUT_PRICE_PER_MILLION_USD } from "@/lib/ai/usage-events"
import { aiUsageFeatureLabel, type AiUsageMetrics, type AiUsageQuery, type AiUsageRow, type AiUsageSummary } from "../usage"
import { USAGE_KEY_ALL, usageKeyMatch } from "../usage-key-filter"
import { API_KEY_ID_PATTERN, hasKeyBilling } from "../api-keys"
import type { AiCostTotalsDto } from "../costs"
import { billingOf, billingSummary } from "@/features/ai-billing/schemas"
import { loggerFor } from "@/lib/logger"

/** Grupo bruto da agregação (somas + quantos registros não informaram cada métrica). */
export interface AiUsageRawGroup {
    _id: string | Types.ObjectId | null
    requests: number
    failedRequests: number
    inputTokens: number
    outputTokens: number
    totalTokens: number
    costUsd: number
    missingInput: number
    missingOutput: number
    missingTokenRequests: number
    missingCostRequests: number
}

const SUM_KEYS = ["requests", "failedRequests", "inputTokens", "outputTokens", "totalTokens", "costUsd", "missingInput", "missingOutput", "missingTokenRequests", "missingCostRequests"] as const

const isMissing = (field: string) => ({ $eq: [{ $ifNull: [`$${field}`, null] }, null] })
const countMissing = (field: string) => ({ $sum: { $cond: [isMissing(field), 1, 0] } })

/**
 * Custo por registro, conforme `usageCost` do provedor: `tariff` (JEV) = tokens de entrada ×
 * US$ 0,042/MTok (saída gratuita); `reported` (Vercel AI Gateway) = o custo gravado em cada registro,
 * informado pelo próprio provedor; os demais não têm custo ("não informado").
 */
export function costExpression(provider: AiProviderId) {
    const source = getAiProvider(provider).usageCost
    if (source === "reported") return { $ifNull: ["$costUsd", null] }
    if (source !== "tariff") return { $literal: null }
    return { $cond: [isMissing("inputTokens"), null, { $divide: [{ $multiply: ["$inputTokens", JEV_INPUT_PRICE_PER_MILLION_USD] }, 1_000_000] }] }
}

function groupStage(by: string) {
    return {
        $group: {
            _id: by,
            requests: { $sum: 1 },
            failedRequests: { $sum: { $cond: [{ $eq: ["$ok", false] }, 1, 0] } },
            inputTokens: { $sum: "$inputTokens" },
            outputTokens: { $sum: "$outputTokens" },
            totalTokens: { $sum: "$totalTokens" },
            costUsd: { $sum: "$costUsd" },
            missingInput: countMissing("inputTokens"),
            missingOutput: countMissing("outputTokens"),
            missingTokenRequests: countMissing("totalTokens"),
            missingCostRequests: countMissing("costUsd"),
        },
    }
}

/** Custos por grupo (ZC-63): total, por uso e por empresa, da agregação única `computeProviderCosts`. */
export interface AiUsageCosts {
    total: AiCostTotalsDto | null
    features: ReadonlyMap<string, AiCostTotalsDto>
    companies: ReadonlyMap<string | null, AiCostTotalsDto>
}

function toMetrics(group: Omit<AiUsageRawGroup, "_id">, cost: AiCostTotalsDto | null = null): AiUsageMetrics {
    const known = (sum: number, missing: number) => (group.requests > 0 && missing === group.requests ? null : sum)
    return {
        requests: group.requests,
        failedRequests: group.failedRequests,
        inputTokens: known(group.inputTokens, group.missingInput),
        outputTokens: known(group.outputTokens, group.missingOutput),
        totalTokens: known(group.totalTokens, group.missingTokenRequests),
        costUsd: known(group.costUsd, group.missingCostRequests),
        missingTokenRequests: group.missingTokenRequests,
        missingCostRequests: group.missingCostRequests,
        cost,
    }
}

function toRows(groups: readonly AiUsageRawGroup[], label: (key: string | null) => string, costOf: (key: string | null) => AiCostTotalsDto | null = () => null): AiUsageRow[] {
    return [...groups]
        .sort((a, b) => b.requests - a.requests)
        .map((group) => {
            const key = group._id === null || group._id === undefined ? null : String(group._id)
            return { key, label: label(key), ...toMetrics(group, costOf(key)) }
        })
}

/**
 * Junta os grupos por uso de IA e por empresa e o total do período (métrica desconhecida nunca
 * vira zero). `companyNames`: id → nome; empresa sem registro aparece como "Empresa removida".
 */
export function summarizeAiUsage(
    features: readonly AiUsageRawGroup[],
    companies: readonly AiUsageRawGroup[],
    companyNames: ReadonlyMap<string, string>,
    costs: AiUsageCosts | null = null,
    plan: AiUsageSummary["plan"] = null,
): AiUsageSummary {
    const total = Object.fromEntries(SUM_KEYS.map((key) => [key, features.reduce((sum, group) => sum + (group[key] ?? 0), 0)])) as Omit<AiUsageRawGroup, "_id">
    return {
        total: toMetrics(total, costs?.total ?? null),
        features: toRows(features, aiUsageFeatureLabel, (key) => (key === null ? null : (costs?.features.get(key) ?? null))),
        companies: toRows(
            companies,
            (id) => (id === null ? "Sem empresa" : (companyNames.get(id) ?? "Empresa removida")),
            (key) => costs?.companies.get(key) ?? null,
        ),
        plan,
    }
}

/**
 * Consumo retido (180 dias) de um provedor no período: total, por uso de IA e por empresa — todos
 * recortados pela chave de API escolhida (`query.key`).
 */
export async function getAiUsage(provider: AiProviderId, query: AiUsageQuery): Promise<AiUsageSummary> {
    await dbConnect()
    const filtered = query.key && query.key !== USAGE_KEY_ALL
    const currentKeyIds = filtered ? ((await loadStoredIntegration(getAiProvider(provider).integrationId))?.apiKeys ?? []).map((key) => key.id) : []
    const createdAt = {
        ...(query.from ? { $gte: new Date(query.from) } : {}),
        ...(query.to ? { $lte: new Date(query.to) } : {}),
    }
    const [facets] = await AiUsageLog.aggregate<{ features: AiUsageRawGroup[]; companies: AiUsageRawGroup[] }>([
        { $match: { provider, ...(query.from || query.to ? { createdAt } : {}), ...usageKeyMatch(query.key, currentKeyIds) } },
        { $project: { feature: 1, companyId: 1, ok: 1, inputTokens: 1, outputTokens: 1, totalTokens: 1, costUsd: costExpression(provider) } },
        { $facet: { features: [groupStage("$feature")], companies: [groupStage("$companyId")] } },
    ])
    const features = facets?.features ?? []
    const companies = facets?.companies ?? []
    const ids = companies.map((group) => group._id).filter((id): id is Types.ObjectId | string => id !== null && id !== undefined)
    const rows = ids.length ? await Company.find({ _id: { $in: ids } }).select("_id nome").lean() : []
    // Custo de tabela e efetivo (ZC-63): mesma agregação do painel; falha só tira os custos da aba.
    const { computeProviderCosts } = await import("@/features/ai-billing/server/usage-costs")
    const costs = await computeProviderCosts({ provider, from: query.from, to: query.to, key: query.key }).catch((error: unknown) => {
        loggerFor({ module: "ai", feature: "usage" }).warn({ provider, err: error instanceof Error ? error.message : String(error) }, "[ai] custos do consumo indisponíveis")
        return null
    })
    const plan = await keyPlanOf(provider, query.key)
    return summarizeAiUsage(features, companies, new Map(rows.map((row) => [String(row._id), row.nome])), costs, plan)
}

/** Resumo do plano da chave filtrada (uma chave do chaveiro); sem chave filtrada ou provedor sem plano, `null`. */
async function keyPlanOf(provider: AiProviderId, key: string | undefined): Promise<AiUsageSummary["plan"]> {
    if (!key || !API_KEY_ID_PATTERN.test(key) || !hasKeyBilling(provider)) return null
    const stored = await loadStoredIntegration(getAiProvider(provider).integrationId)
    const item = stored?.apiKeys?.find((candidate) => candidate.id === key)
    if (!item) return null
    const billing = billingOf(item.billing)
    const notices =
        billing.mode === "usage"
            ? []
            : await import("@/features/ai-billing/server/key-notices")
                  .then(({ keyBillingNotices }) => keyBillingNotices(provider, stored?.apiKeys ?? [item]))
                  .then((map) => map.get(item.id) ?? [])
                  .catch(() => [])
    return { keyName: item.name, summary: billingSummary(billing), notices }
}
