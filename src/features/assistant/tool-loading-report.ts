/**
 * Cálculos do relatório da entrega das ferramentas e do cache de prompt (`scripts/assistant-tool-loading-report.ts`;
 * módulo PURO, só números). As linhas vêm de `assistant_messages` e, para a estimativa de cache dos turnos sem detalhe
 * por etapa (ZC-88 e anteriores), de `ai_usage_logs`.
 *
 * Cache por turno:
 * - **ZC-91**: medido no próprio turno (`toolStats.etapasDetalhe`: tokens lidos do cache ÷ tokens de entrada de cada
 *   etapa). É a referência inequívoca entre consumo e turno.
 * - **Antes (estimativa pelo consumo)**: `ai_usage_logs` não guarda a conversa, então cada resposta é casada com o
 *   registro do mesmo provedor/modelo iniciado dentro da duração dela. Só vale correspondência inequívoca: exatamente
 *   um registro candidato, que não é candidato de outra resposta. Turnos simultâneos com o mesmo modelo (de qualquer
 *   pessoa) deixam a correspondência ambígua e ficam fora, contados à parte. A proporção usa o total de entrada do
 *   registro (`inputTokens`, que inclui os tokens gravados no cache); sem o total, só reconstrói com os três componentes
 *   (sem cache, lidos e gravados), senão o registro fica fora.
 */

export interface ReportStep {
    primeiroTrechoMs: number | null
    entrada: number | null
    cacheLido: number | null
}

export interface ReportUsage {
    provider: string
    model: string
    startedAt: Date | string | null
    inputTokens?: number | null
    tokenDetails: { noCache: number | null; cacheRead: number | null; cacheWrite?: number | null } | null
}

export interface ReportRow {
    createdAt: Date | string
    model: string | null
    status: "complete" | "interrupted" | "error"
    durationMs: number | null
    usage: { inputTokens: number | null } | null
    parts: Array<{ type: string }>
    toolStats?: { modo: string; etapas: number; tokensEntradaPorEtapa: number[]; etapasDetalhe?: ReportStep[]; preparoMs?: number | null } | null
}

export function percentile(values: number[], p: number): number | null {
    const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b)
    if (sorted.length === 0) return null
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!
}

export const fmt = (value: number | null, unit = "") => (value == null ? "—" : `${Math.round(value).toLocaleString("pt-BR")}${unit}`)
const pair = (values: number[], unit = "") => `${fmt(percentile(values, 50), unit)} / ${fmt(percentile(values, 90), unit)}`

/** Tokens lidos do cache ÷ tokens de entrada, só nas etapas em que o provedor informa cache (`null` sem dado). */
export function stepsCacheRatio(steps: readonly ReportStep[]): number | null {
    const reported = steps.filter((step) => step.cacheLido != null && step.entrada)
    const input = reported.reduce((total, step) => total + (step.entrada ?? 0), 0)
    return input ? reported.reduce((total, step) => total + (step.cacheLido ?? 0), 0) / input : null
}

/** Total de entrada do registro: o gravado; sem ele, só com os três componentes informados. */
export function usageInputOf(log: ReportUsage): number | null {
    if (typeof log.inputTokens === "number") return log.inputTokens
    const details = log.tokenDetails
    if (!details || details.noCache == null || details.cacheRead == null || details.cacheWrite == null) return null
    return details.noCache + details.cacheRead + details.cacheWrite
}

/** Lidos do cache ÷ total de entrada dos registros que informam os dois (`null` sem dado). */
export function usageCacheRatio(logs: readonly ReportUsage[]): number | null {
    const usable = logs.filter((log) => log.tokenDetails?.cacheRead != null && usageInputOf(log))
    const input = usable.reduce((total, log) => total + usageInputOf(log)!, 0)
    return input ? usable.reduce((total, log) => total + (log.tokenDetails?.cacheRead ?? 0), 0) / input : null
}

const timeOf = (value: Date | string | null) => (value == null ? NaN : new Date(value).getTime())

/**
 * Casa cada resposta com o seu registro de consumo, só quando inequívoco: exatamente um candidato (mesmo
 * provedor/modelo, iniciado dentro da duração da resposta, folga de 2 s) e que não seja candidato de outra resposta.
 */
export function matchUsage(rows: readonly ReportRow[], usage: readonly ReportUsage[]): { matched: Map<ReportRow, ReportUsage>; ambiguous: Set<ReportRow> } {
    const candidates = new Map<ReportRow, ReportUsage[]>()
    const claims = new Map<ReportUsage, number>()
    for (const row of rows) {
        const end = timeOf(row.createdAt)
        const start = end - (row.durationMs ?? 0) - 2_000
        const found = usage.filter((log) => `${log.provider}/${log.model}` === row.model && timeOf(log.startedAt) >= start && timeOf(log.startedAt) <= end)
        candidates.set(row, found)
        for (const log of found) claims.set(log, (claims.get(log) ?? 0) + 1)
    }
    const matched = new Map<ReportRow, ReportUsage>()
    const ambiguous = new Set<ReportRow>()
    for (const [row, found] of candidates) {
        if (found.length === 1 && claims.get(found[0]!) === 1) matched.set(row, found[0]!)
        else if (found.length > 1 || (found.length === 1 && claims.get(found[0]!)! > 1)) ambiguous.add(row)
    }
    return { matched, ambiguous }
}

export const generationOf = (row: ReportRow) => (!row.toolStats ? "antes (sem contagem)" : row.toolStats.etapasDetalhe ? `ZC-91 ${row.toolStats.modo}` : `ZC-88 ${row.toolStats.modo}`)

export const REPORT_HEADER = [
    "| Geração e modo | Turnos | Turnos encerrados | Etapas por turno p50/p90 | Tokens de entrada por etapa p50/p90 | Primeiro trecho por etapa p50/p90 | Cache na 1ª etapa | Cache nas seguintes | Cache por turno (medido, ZC-91) | Cache por turno (estimativa pelo consumo) | Preparo do app p50/p90 | Duração p50/p90 |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
]

export function summarizeRows(label: string, rows: readonly ReportRow[], usage: { matched: Map<ReportRow, ReportUsage>; ambiguous: Set<ReportRow> }): string {
    const toolSteps = (row: ReportRow) => row.parts.filter((part) => part.type === "tool").length + 1
    const steps = rows.map((row) => row.toolStats?.etapas ?? toolSteps(row))
    const perStep = rows.flatMap((row) => (row.toolStats ? row.toolStats.tokensEntradaPorEtapa : row.usage?.inputTokens != null ? [row.usage.inputTokens / toolSteps(row)] : []))
    const detail = rows.map((row) => row.toolStats?.etapasDetalhe ?? [])
    const firstChunk = detail.flatMap((items) => items.map((step) => step.primeiroTrechoMs ?? NaN))
    const prep = rows.map((row) => row.toolStats?.preparoMs ?? NaN)
    const duration = rows.map((row) => (row.durationMs ?? NaN) / 1000)
    const done = rows.filter((row) => row.status === "complete").length
    const ratio = (value: number | null) => fmt(value == null ? null : value * 100, "%")
    const measured = ratio(stepsCacheRatio(detail.flat()))
    const logs = rows.flatMap((row) => (usage.matched.has(row) ? [usage.matched.get(row)!] : []))
    const ambiguous = rows.filter((row) => usage.ambiguous.has(row)).length
    const estimate = `${ratio(usageCacheRatio(logs))} (${logs.length} turnos${ambiguous ? `; ${ambiguous} ambíguos fora` : ""})`
    return `| ${label} | ${rows.length} | ${rows.length ? fmt((done / rows.length) * 100, "%") : "—"} | ${pair(steps)} | ${pair(perStep)} | ${pair(firstChunk, " ms")} | ${ratio(stepsCacheRatio(detail.flatMap((items) => items.slice(0, 1))))} | ${ratio(stepsCacheRatio(detail.flatMap((items) => items.slice(1))))} | ${measured} | ${estimate} | ${pair(prep, " ms")} | ${pair(duration, " s")} |`
}
