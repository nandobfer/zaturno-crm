import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import { Company } from "@/lib/db/models/Company"
import { isDedicatedTranscriptionModel, isAiProviderId, getAiProvider, AI_PROVIDERS } from "@/lib/ai/providers"
import { missingCost } from "@/lib/ai/pricing/compute"
import { TRANSCRIPTION_NO_PRICE_REASON, type ListCost } from "@/lib/ai/pricing/types"
import { loadStoredIntegration } from "@/lib/integrations/store"
import { loggerFor } from "@/lib/logger"
import { aiCostAgentMatch, aiCostAgentOf, aiCostCompanyMatch, AI_COST_AGENT_IDS, AI_COST_AGENT_LABELS, AI_COSTS_NO_COMPANY, averageOf, type AiCostAgentDto, type AiCostCompanyOptionDto, type AiCostAgentId, type AiCostDayDto, type AiCostRowDto, type AiCostSummaryDto, type AiCostTotalsDto } from "@/features/ai/costs"
import { aiUsageFeatureLabel } from "@/features/ai/usage"
import { USAGE_KEY_ALL, usageKeyMatch } from "@/features/ai/usage-key-filter"
import { stepEffectiveCost, sumStepCosts, type CostStepInput, type CostTotals, type StepCost } from "../effective"
import { brasiliaDateKey } from "../money"
import { buildBillingLookup } from "./billing-context"

/**
 * Custo de tabela e custo efetivo das chamadas de IA (ZC-63) — SOMENTE servidor, agregação ÚNICA usada pelo painel
 * "Custos por agente", pela aba Consumo dos provedores e pela ferramenta MCP (os números nunca divergem).
 *
 * `ai_usage_logs` tem uma linha por chamada (o Agente Atendente chama muito), então o Mongo agrupa em **células**
 * por hora (UTC), provedor, modelo, chave, uso, empresa, com/sem preço e estimado. Cada célula vira um
 * `CostStepInput` (instante = início da hora) e passa pelo mesmo `stepEffectiveCost` portado do Opex. O efetivo é
 * linear, então o resultado é o mesmo do cálculo chamada a chamada; as exceções são o corte de esgotamento dos
 * créditos (precisão de 1 hora) e o `min(1, …)` do rateio da assinatura, aplicado por célula.
 *
 * Registros sem `listCost` (histórico anterior à ZC-63) recebem, na primeira leitura, a estimativa pelo preço atual e
 * os tokens de entrada e saída (sem a separação do cache), gravada uma vez com `estimated: true`. Chamada com falha e
 * sem tokens não tem custo (`listCost: null`) e fica fora dos totais parciais.
 */

const log = () => loggerFor({ module: "ai-billing", source: "usage-costs" })
const DAY_MS = 86_400_000
/** Lote da estimativa do histórico (por leitura; o resto fica para a próxima, sem segurar a tela). */
const ESTIMATE_BATCH = 2_000
const ESTIMATE_MAX_PER_READ = 20_000
/** Fontes em que o valor vem da própria resposta do provedor (exato, nunca estimado). */
const EXACT_SOURCES = new Set<ListCost["source"]>(["opencode-go-response", "vercel-gateway-reported"])

export interface AiCostsFilter {
    from?: string
    to?: string
    provider?: string
    /** Filtro de chave da aba Consumo (`usage-key-filter`). */
    key?: string
    agent?: AiCostAgentId
    /** Empresa: id ou `none` (chamadas sem empresa). */
    company?: string
}

interface CellGroup {
    _id: { hour: Date; provider: string; model: string; apiKeyId: string | null; feature: string; companyId: Types.ObjectId | string | null; priced: boolean; estimated: boolean; costless: boolean }
    requests: number
    failedRequests: number
    listUsd: number
    allowanceUsd: number
    allowanceCount: number
    extraUsd: number
    extraCount: number
}

export interface CostCell {
    hour: Date
    provider: string
    model: string
    apiKeyId: string | null
    feature: string
    companyId: string | null
    requests: number
    failedRequests: number
    /** Chamadas sem custo (falha sem tokens): só contam em chamadas e falhas. */
    costless: boolean
    cost: StepCost | null
}

async function matchOf(filter: AiCostsFilter): Promise<Record<string, unknown>> {
    const createdAt = { ...(filter.from ? { $gte: new Date(filter.from) } : {}), ...(filter.to ? { $lte: new Date(filter.to) } : {}) }
    const keyFiltered = filter.provider && filter.key && filter.key !== USAGE_KEY_ALL
    const currentKeyIds = keyFiltered && isAiProviderId(filter.provider!) ? ((await loadStoredIntegration(getAiProvider(filter.provider as never).integrationId))?.apiKeys ?? []).map((key) => key.id) : []
    return {
        ...(filter.from || filter.to ? { createdAt } : {}),
        ...(filter.provider ? { provider: filter.provider } : {}),
        ...(keyFiltered ? usageKeyMatch(filter.key, currentKeyIds) : {}),
        ...aiCostAgentMatch(filter.agent),
        ...aiCostCompanyMatch(filter.company, (id) => new Types.ObjectId(id)),
    }
}

interface PendingRow {
    _id: Types.ObjectId
    provider: string
    model: string
    ok: boolean
    inputTokens: number | null
    outputTokens: number | null
    createdAt: Date
    startedAt?: Date | null
    costUsd?: number | null
    billing?: { source: string | null; allowanceUsd: number | null; listCostUsd: number | null } | null
}

/** Estimativa do histórico (preço atual, tokens de entrada e saída sem cache), gravada uma vez. */
export async function estimateMissingListCosts(match: Record<string, unknown>): Promise<number> {
    let written = 0
    const { createStepPricer } = await import("@/lib/ai/pricing/server")
    while (written < ESTIMATE_MAX_PER_READ) {
        const rows = await AiUsageLog.find({ ...match, listCost: { $exists: false } })
            .select({ provider: 1, model: 1, ok: 1, inputTokens: 1, outputTokens: 1, createdAt: 1, startedAt: 1, costUsd: 1, billing: 1 })
            .limit(ESTIMATE_BATCH)
            .lean<PendingRow[]>()
        if (!rows.length) break
        const groups = new Map<string, PendingRow[]>()
        for (const row of rows) groups.set(`${row.provider}\u0000${row.model}`, [...(groups.get(`${row.provider}\u0000${row.model}`) ?? []), row])
        const ops: Parameters<typeof AiUsageLog.bulkWrite>[0] = []
        for (const group of groups.values()) {
            const { provider, model } = group[0]!
            const dedicated = isAiProviderId(provider) && isDedicatedTranscriptionModel(provider, model)
            const pricer = dedicated ? null : await createStepPricer({ provider, model }).catch(() => null)
            for (const row of group) {
                let listCost: ListCost | null
                if (!row.ok && row.inputTokens === null && row.outputTokens === null) listCost = null
                else if (dedicated) listCost = missingCost(TRANSCRIPTION_NO_PRICE_REASON)
                else if (!pricer) listCost = missingCost("Tabela de preço indisponível na estimativa do histórico")
                else {
                    // Vercel AI Gateway: o custo já informado (`costUsd` > 0) vale como custo de tabela; 0 (BYOK) ou nulo vai pelo catálogo.
                    const reportedUsd = provider === "vercel-gateway" ? (row.costUsd ?? null) : null
                    const priced = pricer.price({ input: row.inputTokens, noCache: null, cacheRead: null, cacheWrite: null, output: row.outputTokens, reasoning: null }, new Date(row.startedAt ?? row.createdAt), row.billing ?? null, reportedUsd)
                    // Go e Gateway informam o custo na própria resposta: o valor é exato, não estimado.
                    listCost = { ...priced, estimated: priced.usd !== null && !EXACT_SOURCES.has(priced.source) }
                }
                ops.push({ updateOne: { filter: { _id: row._id, listCost: { $exists: false } }, update: { $set: { listCost } } } })
            }
        }
        if (ops.length) {
            const result = await AiUsageLog.bulkWrite(ops).catch((error: unknown) => {
                log().warn({ err: error instanceof Error ? error.message : String(error) }, "[ai-billing] falha ao gravar a estimativa do custo de tabela")
                return null
            })
            if (!result) break
            written += ops.length
        }
        if (rows.length < ESTIMATE_BATCH) break
    }
    return written
}

/** Células do período (custo efetivo calculado), já com a estimativa do histórico gravada. */
export async function loadCostCells(filter: AiCostsFilter): Promise<CostCell[]> {
    await dbConnect()
    const match = await matchOf(filter)
    await estimateMissingListCosts(match).catch((error: unknown) => log().warn({ err: error instanceof Error ? error.message : String(error) }, "[ai-billing] estimativa do histórico falhou"))
    const isNull = (field: string) => ({ $eq: [{ $ifNull: [field, null] }, null] })
    const groups = await AiUsageLog.aggregate<CellGroup>([
        { $match: match },
        {
            $group: {
                _id: {
                    hour: { $dateTrunc: { date: "$createdAt", unit: "hour" } },
                    provider: "$provider",
                    model: "$model",
                    apiKeyId: { $ifNull: ["$apiKeyId", null] },
                    feature: "$feature",
                    companyId: { $ifNull: ["$companyId", null] },
                    priced: { $not: [isNull("$listCost.usd")] },
                    estimated: { $eq: ["$listCost.estimated", true] },
                    // `listCost: null` gravado = sem custo (falha sem tokens).
                    costless: { $eq: [{ $type: "$listCost" }, "null"] },
                },
                requests: { $sum: 1 },
                failedRequests: { $sum: { $cond: [{ $eq: ["$ok", false] }, 1, 0] } },
                listUsd: { $sum: { $ifNull: ["$listCost.usd", 0] } },
                allowanceUsd: { $sum: { $ifNull: ["$billing.allowanceUsd", 0] } },
                allowanceCount: { $sum: { $cond: [isNull("$billing.allowanceUsd"), 0, 1] } },
                // Go: `costUsd` = cobrado + cota; o uso extra (cobrado à parte) é a diferença.
                extraUsd: { $sum: { $cond: [{ $and: [{ $eq: ["$provider", "opencode-go"] }, { $not: [isNull("$costUsd")] }] }, { $max: [0, { $subtract: ["$costUsd", { $ifNull: ["$billing.allowanceUsd", 0] }] }] }, 0] } },
                extraCount: { $sum: { $cond: [{ $and: [{ $eq: ["$provider", "opencode-go"] }, { $not: [isNull("$costUsd")] }] }, 1, 0] } },
            },
        },
    ])
    const cells = groups.map((group) => {
        const id = group._id
        const input: CostStepInput | null = id.costless
            ? null
            : {
                  id: `${id.hour.toISOString()}|${id.provider}|${id.model}|${id.apiKeyId}|${id.feature}|${id.companyId}`,
                  at: new Date(id.hour),
                  provider: id.provider,
                  model: id.model,
                  apiKeyId: id.apiKeyId,
                  listUsd: id.priced ? group.listUsd : null,
                  estimated: id.estimated,
                  allowanceUsd: group.allowanceCount > 0 ? group.allowanceUsd : null,
                  extraUsd: group.extraCount > 0 ? group.extraUsd : null,
              }
        return { group, input }
    })
    const inputs = cells.map((cell) => cell.input).filter((input): input is CostStepInput => input !== null)
    const lookup = inputs.length ? await buildBillingLookup(inputs) : null
    return cells.map(({ group, input }) => ({
        hour: new Date(group._id.hour),
        provider: group._id.provider,
        model: group._id.model,
        apiKeyId: group._id.apiKeyId,
        feature: group._id.feature,
        companyId: group._id.companyId === null ? null : String(group._id.companyId),
        requests: group.requests,
        failedRequests: group.failedRequests,
        costless: input === null,
        cost: input && lookup ? stepEffectiveCost(input, lookup) : null,
    }))
}

function totalsOf(cells: readonly CostCell[]): AiCostTotalsDto & { requests: number; failedRequests: number } {
    const totals: CostTotals = sumStepCosts(cells.map((cell) => cell.cost).filter((cost): cost is StepCost => cost !== null))
    return {
        listUsd: totals.listUsd,
        listBrl: totals.listBrl,
        effectiveUsd: totals.effectiveUsd,
        effectiveBrl: totals.effectiveBrl,
        savingsUsd: totals.savingsUsd,
        savingsBrl: totals.savingsBrl,
        partial: totals.partial,
        brlPartial: totals.brlPartial,
        missingPrices: totals.missingPrices,
        estimated: totals.estimated,
        notices: totals.notices,
        requests: cells.reduce((sum, cell) => sum + cell.requests, 0),
        failedRequests: cells.reduce((sum, cell) => sum + cell.failedRequests, 0),
    }
}

/** Linhas por uma dimensão, do maior custo efetivo (ou de tabela) para o menor; depois por chamadas. */
export function costRowsBy(cells: readonly CostCell[], keyOf: (cell: CostCell) => { key: string; label: string }): AiCostRowDto[] {
    const groups = new Map<string, { label: string; cells: CostCell[] }>()
    for (const cell of cells) {
        const { key, label } = keyOf(cell)
        const group = groups.get(key) ?? { label, cells: [] }
        group.cells.push(cell)
        groups.set(key, group)
    }
    return [...groups.entries()]
        .map(([key, group]) => ({ key, label: group.label, ...totalsOf(group.cells) }))
        .sort((a, b) => (b.effectiveUsd ?? b.listUsd ?? -1) - (a.effectiveUsd ?? a.listUsd ?? -1) || b.requests - a.requests)
}

/** Dias corridos (Brasília) do período; sem início, desde a primeira célula. */
export function calendarDaysOf(filter: Pick<AiCostsFilter, "from" | "to">, cells: readonly CostCell[], now = new Date()): number {
    const first = filter.from ? new Date(filter.from) : cells.length ? new Date(Math.min(...cells.map((cell) => cell.hour.getTime()))) : null
    if (!first) return 0
    const lastInstant = filter.to ? new Date(Math.min(new Date(filter.to).getTime(), now.getTime())) : now
    const start = Date.parse(`${brasiliaDateKey(first)}T00:00:00Z`)
    const end = Date.parse(`${brasiliaDateKey(lastInstant)}T00:00:00Z`)
    return end < start ? 0 : Math.round((end - start) / DAY_MS) + 1
}

function agentDto(key: AiCostAgentId, label: string, cells: readonly CostCell[], calendarDays: number): AiCostAgentDto {
    const totals = totalsOf(cells)
    const activeDays = new Set(cells.map((cell) => brasiliaDateKey(cell.hour))).size
    const pair = (usd: number | null, brl: number | null, divisor: number) => ({ usd: averageOf(usd, divisor), brl: averageOf(brl, divisor) })
    const averages = (divisor: number) => ({ list: pair(totals.listUsd, totals.listBrl, divisor), effective: pair(totals.effectiveUsd, totals.effectiveBrl, divisor) })
    return { key, label, ...totals, perCall: averages(totals.requests), perCalendarDay: averages(calendarDays), perActiveDay: averages(activeDays), activeDays }
}

function daysOf(cells: readonly CostCell[]): AiCostDayDto[] {
    const byDay = new Map<string, CostCell[]>()
    for (const cell of cells) {
        const date = brasiliaDateKey(cell.hour)
        byDay.set(date, [...(byDay.get(date) ?? []), cell])
    }
    return [...byDay.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, list]) => {
            const totals = totalsOf(list)
            return { date, listUsd: totals.listUsd, effectiveUsd: totals.effectiveUsd, listBrl: totals.listBrl, effectiveBrl: totals.effectiveBrl, partial: totals.partial }
        })
}

const PROVIDER_NAMES = new Map<string, string>(AI_PROVIDERS.map((provider) => [provider.id, provider.name]))
const providerName = (id: string) => PROVIDER_NAMES.get(id) ?? id

async function companyNames(cells: readonly CostCell[]): Promise<Map<string, string>> {
    const ids = [...new Set(cells.map((cell) => cell.companyId).filter((id): id is string => id !== null))]
    const rows = ids.length ? await Company.find({ _id: { $in: ids } }).select("_id nome").lean() : []
    return new Map(rows.map((row) => [String(row._id), row.nome]))
}

const NO_COMPANY_LABEL = "Sem empresa"
const REMOVED_COMPANY_LABEL = "Empresa removida"

/**
 * Opções do filtro de empresa: empresas com uso no período e agente, ignorando o próprio filtro de empresa (a lista
 * não encolhe para uma opção só). A empresa filtrada sempre entra, mesmo sem uso no período.
 */
export async function companyOptionsOf(filter: AiCostsFilter): Promise<AiCostCompanyOptionDto[]> {
    await dbConnect()
    const match = await matchOf({ ...filter, company: undefined })
    const rows = await AiUsageLog.aggregate<{ _id: Types.ObjectId | string | null }>([{ $match: match }, { $group: { _id: { $ifNull: ["$companyId", null] } } }])
    const ids = new Set(rows.map((row) => row._id).filter((id): id is Types.ObjectId | string => id !== null).map(String))
    const hasNone = rows.some((row) => row._id === null) || filter.company === AI_COSTS_NO_COMPANY
    if (filter.company && filter.company !== AI_COSTS_NO_COMPANY) ids.add(filter.company)
    const companies = ids.size ? await Company.find({ _id: { $in: [...ids] } }).select("_id nome").lean() : []
    const names = new Map(companies.map((row) => [String(row._id), row.nome]))
    const options = [...ids].map((id) => ({ value: id, label: names.get(id) ?? REMOVED_COMPANY_LABEL })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
    return hasNone ? [...options, { value: AI_COSTS_NO_COMPANY, label: NO_COMPANY_LABEL }] : options
}

/** Nome do plano da célula ("Chave X · Assinatura"), vindo do custo efetivo. */
const planOf = (cell: CostCell) => (cell.cost ? cell.cost.planLabel : cell.apiKeyId ? "Sem custo" : "Sem chave identificada")

/** Painel "Custos por agente": totais, por agente (com médias), por dia e a divisão por provedor, modelo, plano e empresa. */
export async function computeAiCosts(filter: AiCostsFilter): Promise<AiCostSummaryDto> {
    const [cells, companyOptions] = await Promise.all([loadCostCells(filter), companyOptionsOf(filter)])
    const calendarDays = calendarDaysOf(filter, cells)
    const names = await companyNames(cells)
    const companyLabel = filter.company ? (companyOptions.find((option) => option.value === filter.company)?.label ?? REMOVED_COMPANY_LABEL) : null
    const totalLabel = [filter.agent ? AI_COST_AGENT_LABELS[filter.agent] : "Todos os agentes", companyLabel].filter(Boolean).join(" · ")
    const agents = AI_COST_AGENT_IDS.map((agent) => ({ agent, cells: cells.filter((cell) => aiCostAgentOf(cell.feature) === agent) }))
        .filter((item) => item.cells.length > 0)
        .map((item) => agentDto(item.agent, AI_COST_AGENT_LABELS[item.agent], item.cells, calendarDays))
        .sort((a, b) => (b.effectiveUsd ?? b.listUsd ?? -1) - (a.effectiveUsd ?? a.listUsd ?? -1) || b.requests - a.requests)
    return {
        total: agentDto(filter.agent ?? "outros", totalLabel, cells, calendarDays),
        agents,
        days: daysOf(cells),
        calendarDays,
        breakdown: {
            providers: costRowsBy(cells, (cell) => ({ key: cell.provider, label: providerName(cell.provider) })),
            models: costRowsBy(cells, (cell) => ({ key: `${cell.provider}/${cell.model}`, label: `${cell.model} (${providerName(cell.provider)})` })),
            plans: costRowsBy(cells, (cell) => ({ key: `${cell.provider}:${cell.apiKeyId ?? "none"}:${planOf(cell)}`, label: `${providerName(cell.provider)} · ${planOf(cell)}` })),
            companies: costRowsBy(cells, (cell) => ({ key: cell.companyId ?? AI_COSTS_NO_COMPANY, label: cell.companyId === null ? NO_COMPANY_LABEL : (names.get(cell.companyId) ?? REMOVED_COMPANY_LABEL) })),
        },
        companyOptions,
    }
}

/** Custo da aba Consumo de um provedor: total, por uso de IA e por empresa (mesma agregação do painel). */
export async function computeProviderCosts(filter: AiCostsFilter & { provider: string }): Promise<{ total: AiCostTotalsDto; features: Map<string, AiCostTotalsDto>; companies: Map<string | null, AiCostTotalsDto> }> {
    const cells = await loadCostCells(filter)
    const strip = (row: AiCostRowDto | (AiCostTotalsDto & { requests: number; failedRequests: number })): AiCostTotalsDto => ({
        listUsd: row.listUsd,
        listBrl: row.listBrl,
        effectiveUsd: row.effectiveUsd,
        effectiveBrl: row.effectiveBrl,
        savingsUsd: row.savingsUsd,
        savingsBrl: row.savingsBrl,
        partial: row.partial,
        brlPartial: row.brlPartial,
        missingPrices: row.missingPrices,
        estimated: row.estimated,
        notices: row.notices,
    })
    const features = costRowsBy(cells, (cell) => ({ key: cell.feature, label: aiUsageFeatureLabel(cell.feature) }))
    const companies = costRowsBy(cells, (cell) => ({ key: cell.companyId ?? "\u0000none", label: "" }))
    return {
        total: strip(totalsOf(cells)),
        features: new Map(features.map((row) => [row.key, strip(row)])),
        companies: new Map(companies.map((row) => [row.key === "\u0000none" ? null : row.key, strip(row)])),
    }
}
