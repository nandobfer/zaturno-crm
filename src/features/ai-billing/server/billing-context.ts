import { dbConnect } from "@/lib/db"
import { AiSubscriptionDay } from "@/lib/db/models/AiSubscriptionDay"
import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import { getAiProvider, isAiProviderId } from "@/lib/ai/providers"
import { loadStoredIntegration } from "@/lib/integrations/store"
import { loggerFor } from "@/lib/logger"
import { autoExhaustionAt, creditsStartOf } from "../credits"
import { hasSubscriptionApi, type BillingLookup, type CostStepInput, type KeyBillingInfo, type SubscriptionDayTotal } from "../effective"
import { brasiliaDateKey, utcDateKey } from "../money"
import { billingOf } from "../schemas"
import { loadFxRates, requestFxBackfill } from "./fx"

/**
 * Contexto do custo efetivo (ZC-63, portado do Opex OPE-203): planos das chaves das chamadas, PTAX do período, uso
 * total diário das assinaturas e o esgotamento dos créditos. Só lê o banco; o que falta (PTAX, dias das assinaturas)
 * é pedido em segundo plano e as telas recebem `ai-billing-updated` quando chega.
 *
 * Diferença do Opex: a base é `ai_usage_logs` (uma linha por chamada, de todos os usos de IA do CRM), não os passos
 * dos agentes rotineiros. O custo de tabela fica em `listCost.usd`.
 */

const log = () => loggerFor({ module: "ai-billing", source: "context" })
const SUBSCRIPTION_REFRESH_MS = 10 * 60_000
let lastSubscriptionRefresh = 0

function requestSubscriptionRefresh(): void {
    if (Date.now() - lastSubscriptionRefresh < SUBSCRIPTION_REFRESH_MS) return
    lastSubscriptionRefresh = Date.now()
    // A leitura das assinaturas é a do módulo `/ia` da biblioteca (rotina `ai-subscription-days`, ZC-75).
    void import("@/lib/ai/runtime")
        .then(({ iaReady }) => iaReady())
        .then(() => import("@nandobfer/integracoes/modules/integrations/ia/features/ai-billing/server/subscription-days"))
        .then(({ runSubscriptionDaysRoutine }) => runSubscriptionDaysRoutine())
        .catch((error: unknown) => log().warn({ err: error instanceof Error ? error.message : String(error) }, "[ai-billing] leitura das assinaturas em segundo plano falhou"))
}

/** Somente testes. */
export function resetBillingContextForTests(): void {
    lastSubscriptionRefresh = 0
}

/** Planos de todas as chaves cadastradas dos provedores informados (chave removida não aparece). */
export async function loadKeyBillings(providers: readonly string[]): Promise<Map<string, KeyBillingInfo>> {
    const keys = new Map<string, KeyBillingInfo>()
    for (const provider of providers) {
        if (!isAiProviderId(provider)) continue
        const stored = await loadStoredIntegration(getAiProvider(provider).integrationId)
        for (const item of stored?.apiKeys ?? []) keys.set(item.id, { keyId: item.id, name: item.name, provider, billing: billingOf(item.billing) })
    }
    return keys
}

const dayKey = (keyId: string, date: string) => `${keyId}|${date}`

/** Início do dia `AAAA-MM-DD` de Brasília (UTC−3), como instante. */
export const brasiliaDayStart = (date: string) => new Date(`${date}T03:00:00Z`)

/** Monta o contexto para as chamadas (ou células de chamadas) informadas. */
export async function buildBillingLookup(steps: readonly CostStepInput[]): Promise<BillingLookup> {
    await dbConnect()
    const providers = [...new Set(steps.map((step) => step.provider))]
    const keys = await loadKeyBillings(providers)
    const used = [...new Set(steps.map((step) => step.apiKeyId).filter((id): id is string => Boolean(id)))].map((id) => keys.get(id)).filter((key): key is KeyBillingInfo => Boolean(key))

    // PTAX: os dias das chamadas e os inícios dos créditos pagos em R$.
    const brDates = steps.map((step) => brasiliaDateKey(step.at))
    for (const key of used) if (key.billing.mode === "credits" && key.billing.paidCurrency === "BRL") brDates.push(creditsStartOf(key.billing) ?? brDates[0] ?? "")
    const fxDates = brDates.filter(Boolean).sort()
    const fx = fxDates.length ? await loadFxRates(fxDates[0]!, fxDates[fxDates.length - 1]!) : { rates: new Map<string, number>(), missing: [] }
    const neededMissing = fx.missing.filter((date) => fxDates.includes(date))
    if (neededMissing.length) requestFxBackfill(neededMissing)

    // Assinaturas: uso total do dia (API de cota gravada) ou a soma das chamadas do CRM na chave (sem API).
    const subscriptionKeys = used.filter((key) => key.billing.mode === "subscription")
    const utcDates = [...new Set(steps.map((step) => utcDateKey(step.at)))]
    const apiTotals = new Map<string, number>()
    const plainTotals = new Map<string, number>()
    const apiKeys = subscriptionKeys.filter((key) => hasSubscriptionApi(key.provider))
    if (apiKeys.length && utcDates.length) {
        const docs = await AiSubscriptionDay.find({ keyIds: { $in: apiKeys.map((key) => key.keyId) }, date: { $in: utcDates } }).lean()
        for (const doc of docs) for (const keyId of doc.keyIds) apiTotals.set(dayKey(keyId, doc.date), doc.total)
        const missing = steps.some((step) => step.apiKeyId && apiKeys.some((key) => key.keyId === step.apiKeyId) && !apiTotals.has(dayKey(step.apiKeyId, utcDateKey(step.at))))
        if (missing) requestSubscriptionRefresh()
    }
    const plainKeys = subscriptionKeys.filter((key) => !hasSubscriptionApi(key.provider))
    if (plainKeys.length && utcDates.length) {
        const sorted = [...utcDates].sort()
        const rows = await AiUsageLog.aggregate<{ _id: { key: string; date: string }; total: number }>([
            { $match: { apiKeyId: { $in: plainKeys.map((key) => key.keyId) }, createdAt: { $gte: new Date(`${sorted[0]}T00:00:00Z`), $lt: new Date(Date.parse(`${sorted[sorted.length - 1]}T00:00:00Z`) + 86_400_000) }, "listCost.usd": { $ne: null } } },
            { $group: { _id: { key: "$apiKeyId", date: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } } }, total: { $sum: "$listCost.usd" } } },
        ])
        for (const row of rows) plainTotals.set(dayKey(row._id.key, row._id.date), row.total)
    }

    // Créditos: instante em que a soma do CRM passou do valor de face (por hora, a mesma precisão das células).
    const exhausted = new Map<string, Date | null>()
    for (const key of used) {
        if (key.billing.mode !== "credits") continue
        exhausted.set(key.keyId, await creditsExhaustionOf(key))
    }

    return {
        key: (keyId) => keys.get(keyId) ?? null,
        fx: (date) => fx.rates.get(date) ?? null,
        subscriptionDay: (provider, keyId, date): SubscriptionDayTotal =>
            hasSubscriptionApi(provider) ? { kind: "api", total: apiTotals.get(dayKey(keyId, date)) ?? null } : { kind: "routine", total: plainTotals.get(dayKey(keyId, date)) ?? 0 },
        creditsExhaustedAt: (keyId) => exhausted.get(keyId) ?? null,
    }
}

/** Custo de tabela da chave desde o início dos créditos, por hora (UTC), em ordem cronológica. */
export async function creditsUsageByHour(key: KeyBillingInfo): Promise<{ at: Date; listUsd: number }[]> {
    if (key.billing.mode !== "credits") return []
    const start = creditsStartOf(key.billing)
    const rows = await AiUsageLog.aggregate<{ _id: Date; total: number }>([
        { $match: { apiKeyId: key.keyId, ...(start ? { createdAt: { $gte: brasiliaDayStart(start) } } : {}), "listCost.usd": { $ne: null } } },
        { $group: { _id: { $dateTrunc: { date: "$createdAt", unit: "hour" } }, total: { $sum: "$listCost.usd" } } },
        { $sort: { _id: 1 } },
    ])
    return rows.map((row) => ({ at: new Date(row._id), listUsd: row.total }))
}

async function creditsExhaustionOf(key: KeyBillingInfo): Promise<Date | null> {
    if (key.billing.mode !== "credits") return null
    return autoExhaustionAt(await creditsUsageByHour(key), key.billing.faceValueUsd)
}
