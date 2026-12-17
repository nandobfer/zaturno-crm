/**
 * Cálculos do relatório da entrega das ferramentas e do cache de prompt (`scripts/assistant-tool-loading-report.ts`;
 * módulo PURO, só números). As linhas vêm de `assistant_messages` e, para a estimativa de cache dos turnos sem detalhe
 * por etapa (ZC-88 e anteriores), de `ai_usage_logs`.
 *
 * Cache por turno:
 * - **ZC-91**: medido no próprio turno (`toolStats.etapasDetalhe`: tokens lidos do cache ÷ tokens de entrada de cada
 *   etapa). É a referência inequívoca entre consumo e turno.
 * - **Pelo consumo, por turno**: só com referência verificável — desde a ZC-91 o registro de consumo traz `turnRef` (o
 *   id da resposta) e casa por ele; turno sem registro fica indisponível.
 * - **Linha de base (registros sem `turnRef`)**: NÃO é atribuída a turno nem a sessão. Horário e modelo não provam a
 *   origem (a gravação do consumo pode falhar sem impedir a resposta, e excluir uma conversa apaga as respostas mas
 *   mantém o consumo), então o consumo legado aparece só como **agregado da janela**, de todas as conversas, por
 *   provedor/modelo (`legacyWindowLines`). A proporção usa o total de entrada do
 *   registro (`inputTokens`, que inclui os tokens gravados no cache); sem o total, só reconstrói com os três componentes
 *   (sem cache, lidos e gravados), senão o registro fica fora.
 */

export interface ReportStep {
    primeiroTrechoMs: number | null
    entrada: number | null
    cacheLido: number | null
}

export interface ReportUsage {
    /** Id da resposta do assistente que gerou o consumo (ZC-91); ausente nos registros anteriores. */
    turnRef?: string | null
    provider: string
    model: string
    startedAt: Date | string | null
    inputTokens?: number | null
    tokenDetails: { noCache: number | null; cacheRead: number | null; cacheWrite?: number | null } | null
}

export interface ReportRow {
    _id?: unknown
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


/** Casa cada resposta com o seu consumo só pela referência do turno (`turnRef`); sem ela, nada é atribuído. */
export function matchUsage(rows: readonly ReportRow[], usage: readonly ReportUsage[]): Map<ReportRow, ReportUsage[]> {
    const byRef = new Map<string, ReportUsage[]>()
    for (const log of usage) if (log.turnRef) byRef.set(log.turnRef, [...(byRef.get(log.turnRef) ?? []), log])
    const matched = new Map<ReportRow, ReportUsage[]>()
    for (const row of rows) {
        const logs = row._id != null ? byRef.get(String(row._id)) : undefined
        if (logs?.length) matched.set(row, logs)
    }
    return matched
}

/**
 * Linha de base: o consumo sem `turnRef` da janela, de TODAS as conversas, agregado por provedor/modelo (lidos do cache
 * ÷ total de entrada). Não vale por sessão nem por turno.
 */
export function legacyWindowLines(usage: readonly ReportUsage[]): string[] {
    const groups = new Map<string, ReportUsage[]>()
    for (const log of usage) if (!log.turnRef) groups.set(`${log.provider}/${log.model}`, [...(groups.get(`${log.provider}/${log.model}`) ?? []), log])
    if (groups.size === 0) return []
    return [
        "",
        "Linha de base pelo consumo (registros sem referência do turno): agregado da janela, de todas as conversas, sem atribuição a sessão ou turno.",
        "",
        "| Provedor/modelo | Chamadas | Cache (lidos ÷ entrada) |",
        "|---|---|---|",
        ...[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, logs]) => {
            const value = usageCacheRatio(logs)
            return `| ${key} | ${logs.length} | ${fmt(value == null ? null : value * 100, "%")} |`
        }),
    ]
}

export const generationOf = (row: ReportRow) => (!row.toolStats ? "antes (sem contagem)" : row.toolStats.etapasDetalhe ? `ZC-91 ${row.toolStats.modo}` : `ZC-88 ${row.toolStats.modo}`)

export const REPORT_HEADER = [
    "| Geração e modo | Turnos | Turnos encerrados | Etapas por turno p50/p90 | Tokens de entrada por etapa p50/p90 | Primeiro trecho por etapa p50/p90 | Cache na 1ª etapa | Cache nas seguintes | Cache por turno (medido, ZC-91) | Cache por turno (consumo com referência) | Preparo do app p50/p90 | Duração p50/p90 |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
]

export function summarizeRows(label: string, rows: readonly ReportRow[], matched: Map<ReportRow, ReportUsage[]>): string {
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
    const logs = rows.flatMap((row) => matched.get(row) ?? [])
    const turns = rows.filter((row) => matched.has(row)).length
    const estimate = `${ratio(usageCacheRatio(logs))} (${turns} turnos)`
    return `| ${label} | ${rows.length} | ${rows.length ? fmt((done / rows.length) * 100, "%") : "—"} | ${pair(steps)} | ${pair(perStep)} | ${pair(firstChunk, " ms")} | ${ratio(stepsCacheRatio(detail.flatMap((items) => items.slice(0, 1))))} | ${ratio(stepsCacheRatio(detail.flatMap((items) => items.slice(1))))} | ${measured} | ${estimate} | ${pair(prep, " ms")} | ${pair(duration, " s")} |`
}
