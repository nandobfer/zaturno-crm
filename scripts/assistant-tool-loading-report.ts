/**
 * Relatório da entrega das ferramentas e do cache de prompt do Agente Assistente (ZC-88/ZC-91): compara os turnos de
 * `assistant_messages` em três gerações — "antes" (sem `toolStats`), "ZC-88" (`toolStats` sem detalhe por etapa) e
 * "ZC-91" (`toolStats.etapasDetalhe`) — separadas pelo modo (`dynamic`/`full`). Só lê o banco.
 *
 *   npx tsx scripts/assistant-tool-loading-report.ts [--desde 2026-12-01] [--ate 2026-12-31] [--sessoes id1,id2] \
 *     [--mongohost 127.0.0.1]
 *
 * Métricas: turnos, turnos encerrados sem erro nem interrupção (NÃO é taxa de pedidos atendidos: um turno que termina
 * dizendo "não consegui" também conta; o resultado de cada pedido é conferido à parte, ver o guia), etapas por turno,
 * tokens de entrada por etapa, primeiro trecho do provedor por etapa (p50/p90), proporção de cache na 1ª etapa e nas
 * seguintes (tokens lidos do cache ÷ tokens de entrada, só etapas em que o provedor informa cache), preparo do app e
 * duração. Turnos antigos não têm contagem por etapa: o "por etapa" deles é estimado pelo total do turno dividido pelas
 * etapas com ferramenta + 1 (o mesmo critério dos números de produção da ZC-88).
 *
 * Linha de base do cache para TODAS as gerações: a coluna "Cache por turno (consumo)" vem de `ai_usage_logs` (que grava
 * os tokens lidos do cache de cada chamada desde a ZC-63), casando cada resposta com o registro de consumo do mesmo
 * provedor/modelo iniciado dentro da duração dela. É a comparação de cache antes/depois disponível para a ZC-88 e
 * anteriores, que não gravavam o detalhe por etapa; o primeiro trecho por etapa só existe a partir da ZC-91.
 *
 * Requer MONGODB_URI (lido do .env). --mongohost troca só o host (rodar fora do Docker).
 */
import "dotenv/config"
import mongoose from "mongoose"
import { replaceMongoHost } from "../src/features/users/services/bootstrap-admin"

interface StepRow {
    primeiroTrechoMs: number | null
    entrada: number | null
    cacheLido: number | null
}

interface UsageRow {
    provider: string
    model: string
    startedAt: Date | null
    tokenDetails: { noCache: number | null; cacheRead: number | null } | null
}

interface Row {
    createdAt: Date
    model: string | null
    usageLogs?: UsageRow[]
    status: "complete" | "interrupted" | "error"
    durationMs: number | null
    usage: { inputTokens: number | null } | null
    parts: Array<{ type: string }>
    toolStats?: { modo: string; etapas: number; tokensEntradaPorEtapa: number[]; etapasDetalhe?: StepRow[]; preparoMs?: number | null } | null
}

function parseArgs(argv: string[]): Record<string, string> {
    const args: Record<string, string> = {}
    for (let i = 0; i < argv.length; i++) {
        const match = argv[i]?.match(/^--(\w+)$/)
        const value = argv[i + 1]
        if (match && value !== undefined && !value.startsWith("--")) {
            args[match[1]!.toLowerCase()] = value
            i++
        }
    }
    return args
}

function percentile(values: number[], p: number): number | null {
    const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b)
    if (sorted.length === 0) return null
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!
}

const fmt = (value: number | null, unit = "") => (value == null ? "—" : `${Math.round(value).toLocaleString("pt-BR")}${unit}`)
const pair = (values: number[], unit = "") => `${fmt(percentile(values, 50), unit)} / ${fmt(percentile(values, 90), unit)}`

/** Tokens lidos do cache ÷ tokens de entrada, só nas etapas em que o provedor informa cache. */
function cacheRatio(steps: StepRow[]): string {
    const reported = steps.filter((step) => step.cacheLido != null && step.entrada)
    const input = reported.reduce((total, step) => total + (step.entrada ?? 0), 0)
    if (!input) return "—"
    return fmt((reported.reduce((total, step) => total + (step.cacheLido ?? 0), 0) / input) * 100, "%")
}

/** Cache por turno a partir do consumo: lidos do cache ÷ (lidos + sem cache), só registros em que o provedor informa. */
function usageCacheRatio(rows: Row[]): string {
    const logs = rows.flatMap((row) => row.usageLogs ?? []).filter((log) => log.tokenDetails?.cacheRead != null)
    const read = logs.reduce((total, log) => total + (log.tokenDetails?.cacheRead ?? 0), 0)
    const input = read + logs.reduce((total, log) => total + (log.tokenDetails?.noCache ?? 0), 0)
    return input ? fmt((read / input) * 100, "%") : "—"
}

/** Registros de consumo da resposta: mesmo provedor/modelo, iniciados dentro da duração dela (folga de 2 s). */
function attachUsage(rows: Row[], usage: UsageRow[]): void {
    for (const row of rows) {
        const end = new Date(row.createdAt).getTime()
        const start = end - (row.durationMs ?? 0) - 2_000
        row.usageLogs = usage.filter((log) => `${log.provider}/${log.model}` === row.model && log.startedAt && new Date(log.startedAt).getTime() >= start && new Date(log.startedAt).getTime() <= end)
    }
}

const generationOf = (row: Row) => (!row.toolStats ? "antes (sem contagem)" : row.toolStats.etapasDetalhe ? `ZC-91 ${row.toolStats.modo}` : `ZC-88 ${row.toolStats.modo}`)

function summarize(label: string, rows: Row[]): string {
    const toolSteps = (row: Row) => row.parts.filter((part) => part.type === "tool").length + 1
    const steps = rows.map((row) => row.toolStats?.etapas ?? toolSteps(row))
    const perStep = rows.flatMap((row) => (row.toolStats ? row.toolStats.tokensEntradaPorEtapa : row.usage?.inputTokens != null ? [row.usage.inputTokens / toolSteps(row)] : []))
    const detail = rows.map((row) => row.toolStats?.etapasDetalhe ?? [])
    const firstChunk = detail.flatMap((items) => items.map((step) => step.primeiroTrechoMs ?? NaN))
    const prep = rows.map((row) => row.toolStats?.preparoMs ?? NaN)
    const duration = rows.map((row) => (row.durationMs ?? NaN) / 1000)
    const done = rows.filter((row) => row.status === "complete").length
    const firstSteps = detail.flatMap((items) => items.slice(0, 1))
    const laterSteps = detail.flatMap((items) => items.slice(1))
    return `| ${label} | ${rows.length} | ${rows.length ? fmt((done / rows.length) * 100, "%") : "—"} | ${pair(steps)} | ${pair(perStep)} | ${pair(firstChunk, " ms")} | ${cacheRatio(firstSteps)} | ${cacheRatio(laterSteps)} | ${usageCacheRatio(rows)} | ${pair(prep, " ms")} | ${pair(duration, " s")} |`
}

async function main() {
    const args = parseArgs(process.argv.slice(2))
    const uri = process.env.MONGODB_URI
    if (!uri) throw new Error("Defina MONGODB_URI no .env")
    await mongoose.connect(args.mongohost ? replaceMongoHost(uri, args.mongohost) : uri)
    const filter: Record<string, unknown> = { role: "assistant" }
    const createdAt: Record<string, Date> = {}
    if (args.desde) createdAt.$gte = new Date(args.desde)
    if (args.ate) createdAt.$lte = new Date(`${args.ate}T23:59:59.999Z`)
    if (Object.keys(createdAt).length) filter.createdAt = createdAt
    if (args.sessoes) filter.sessionId = { $in: args.sessoes.split(",").map((id) => new mongoose.Types.ObjectId(id.trim())) }
    const rows = (await mongoose.connection
        .collection("assistant_messages")
        .find(filter, { projection: { status: 1, durationMs: 1, usage: 1, "parts.type": 1, toolStats: 1, createdAt: 1, model: 1 } })
        .toArray()) as unknown as Row[]
    if (rows.length) {
        const times = rows.map((row) => new Date(row.createdAt).getTime())
        const from = new Date(Math.min(...times) - Math.max(0, ...rows.map((row) => row.durationMs ?? 0)) - 2_000)
        const usage = (await mongoose.connection
            .collection("ai_usage_logs")
            .find({ feature: "assistant", startedAt: { $gte: from, $lte: new Date(Math.max(...times)) } }, { projection: { provider: 1, model: 1, startedAt: 1, tokenDetails: 1 } })
            .toArray()) as unknown as UsageRow[]
        attachUsage(rows, usage)
    }
    const groups = new Map<string, Row[]>()
    for (const row of rows) groups.set(generationOf(row), [...(groups.get(generationOf(row)) ?? []), row])
    const lines = [
        "| Geração e modo | Turnos | Turnos encerrados | Etapas por turno p50/p90 | Tokens de entrada por etapa p50/p90 | Primeiro trecho por etapa p50/p90 | Cache na 1ª etapa | Cache nas seguintes | Cache por turno (consumo) | Preparo do app p50/p90 | Duração p50/p90 |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
        ...[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, items]) => summarize(label, items)),
    ]
    process.stdout.write(`${lines.join("\n")}\n`)
    await mongoose.disconnect()
}

main().catch(async (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    await mongoose.disconnect().catch(() => undefined)
    process.exit(1)
})
