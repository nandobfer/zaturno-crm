/**
 * Relatório da entrega das ferramentas do Agente Assistente (ZC-88): compara os turnos por modo (`dynamic`, `full` e os
 * antigos, sem `toolStats`, como "antes") a partir de `assistant_messages`. Só lê o banco.
 *
 *   npx tsx scripts/assistant-tool-loading-report.ts [--desde 2026-12-01] [--ate 2026-12-31] [--sessoes id1,id2] \
 *     [--mongohost 127.0.0.1]
 *
 * Métricas por modo: turnos, turnos encerrados sem erro nem interrupção (NÃO é taxa de pedidos atendidos: um turno que
 * termina dizendo "não consegui" também conta; o resultado de cada pedido é conferido à parte, ver o guia), etapas, tokens de entrada por etapa e por turno, duração (p50/p90) e
 * ferramentas enviadas na primeira etapa. Turnos antigos não têm contagem por etapa: o "por etapa" deles é estimado
 * pelo total do turno dividido pelas etapas com ferramenta + 1 (o mesmo critério dos números de produção da issue).
 *
 * Requer MONGODB_URI (lido do .env). --mongohost troca só o host (rodar fora do Docker).
 */
import "dotenv/config"
import mongoose from "mongoose"
import { replaceMongoHost } from "../src/features/users/services/bootstrap-admin"

interface Row {
    status: "complete" | "interrupted" | "error"
    durationMs: number | null
    usage: { inputTokens: number | null } | null
    parts: Array<{ type: string }>
    toolStats?: { modo: string; etapas: number; ferramentasPorEtapa: number[]; tokensEntradaPorEtapa: number[]; buscas: number; carregadasNoTurno: number } | null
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

function summarize(label: string, rows: Row[]): string[] {
    const steps = rows.map((row) => row.toolStats?.etapas ?? row.parts.filter((part) => part.type === "tool").length + 1)
    const perStep = rows.flatMap((row) => (row.toolStats ? row.toolStats.tokensEntradaPorEtapa : row.usage?.inputTokens != null ? [row.usage.inputTokens / (row.parts.filter((part) => part.type === "tool").length + 1)] : []))
    const perTurn = rows.map((row) => row.usage?.inputTokens ?? NaN)
    const duration = rows.map((row) => (row.durationMs ?? NaN) / 1000)
    const firstStep = rows.map((row) => row.toolStats?.ferramentasPorEtapa[0] ?? NaN)
    const done = rows.filter((row) => row.status === "complete").length
    return [
        `| ${label} | ${rows.length} | ${rows.length ? fmt((done / rows.length) * 100, "%") : "—"} | ${pair(steps)} | ${pair(perStep)} | ${pair(perTurn)} | ${pair(duration, " s")} | ${pair(firstStep)} |`,
    ]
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
        .find(filter, { projection: { status: 1, durationMs: 1, usage: 1, "parts.type": 1, toolStats: 1 } })
        .toArray()) as unknown as Row[]
    const groups = new Map<string, Row[]>()
    for (const row of rows) {
        const key = row.toolStats?.modo ?? "antes (sem contagem)"
        groups.set(key, [...(groups.get(key) ?? []), row])
    }
    const lines = [
        "| Modo | Turnos | Turnos encerrados | Etapas p50/p90 | Tokens de entrada por etapa p50/p90 | Tokens de entrada por turno p50/p90 | Duração p50/p90 | Ferramentas na 1ª etapa p50/p90 |",
        "|---|---|---|---|---|---|---|---|",
        ...[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).flatMap(([label, items]) => summarize(label, items)),
    ]
    process.stdout.write(`${lines.join("\n")}\n`)
    await mongoose.disconnect()
}

main().catch(async (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    await mongoose.disconnect().catch(() => undefined)
    process.exit(1)
})
