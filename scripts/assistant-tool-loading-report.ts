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
 * Cache por turno: "medido" nos turnos da ZC-91 (detalhe por etapa do próprio turno) e "estimativa pelo consumo" para
 * todas as gerações, a partir de `ai_usage_logs` (tokens lidos do cache por chamada desde a ZC-63), só com
 * correspondências inequívocas entre resposta e registro — as ambíguas (turnos simultâneos com o mesmo modelo) ficam
 * fora e são contadas. Regras em `src/features/assistant/tool-loading-report.ts`. O primeiro trecho por etapa só existe
 * a partir da ZC-91.
 *
 * Requer MONGODB_URI (lido do .env). --mongohost troca só o host (rodar fora do Docker).
 */
import "dotenv/config"
import mongoose from "mongoose"
import { replaceMongoHost } from "../src/features/users/services/bootstrap-admin"
import { generationOf, matchUsage, REPORT_HEADER, summarizeRows, type ReportRow, type ReportUsage } from "../src/features/assistant/tool-loading-report"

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
    const sessions = args.sessoes ? new Set(args.sessoes.split(",").map((id) => id.trim())) : null
    const projection = { projection: { sessionId: 1, status: 1, durationMs: 1, usage: 1, "parts.type": 1, toolStats: 1, createdAt: 1, model: 1 } }
    const selected = (await mongoose.connection
        .collection("assistant_messages")
        .find(sessions ? { ...filter, sessionId: { $in: [...sessions].map((id) => new mongoose.Types.ObjectId(id)) } } : filter, projection)
        .toArray()) as unknown as Array<ReportRow & { sessionId: unknown }>
    let rows: ReportRow[] = selected
    let usage: ReportUsage[] = []
    if (selected.length) {
        const times = selected.map((row) => new Date(row.createdAt).getTime())
        const from = new Date(Math.min(...times) - Math.max(0, ...selected.map((row) => row.durationMs ?? 0)) - 2_000)
        const to = new Date(Math.max(...times))
        // Todo o consumo do assistente na janela (de qualquer pessoa) e TODAS as respostas que podem ter gerado esse
        // consumo (de qualquer conversa, até o teto do turno depois da janela): o filtro de sessões só vale no resultado.
        usage = (await mongoose.connection
            .collection("ai_usage_logs")
            .find({ feature: "assistant", startedAt: { $gte: from, $lte: to } }, { projection: { turnRef: 1, provider: 1, model: 1, startedAt: 1, inputTokens: 1, tokenDetails: 1 } })
            .toArray()) as unknown as ReportUsage[]
        const concurrent = (await mongoose.connection
            .collection("assistant_messages")
            .find({ role: "assistant", createdAt: { $gte: from, $lte: new Date(to.getTime() + 300_000) } }, projection)
            .toArray()) as unknown as ReportRow[]
        const ids = new Set(selected.map((row) => String(row._id)))
        rows = [...selected, ...concurrent.filter((row) => !ids.has(String(row._id)))]
    }
    const matches = matchUsage(rows, usage)
    rows = selected
    const groups = new Map<string, ReportRow[]>()
    for (const row of rows) groups.set(generationOf(row), [...(groups.get(generationOf(row)) ?? []), row])
    const lines = [...REPORT_HEADER, ...[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, items]) => summarizeRows(label, items, matches))]
    process.stdout.write(`${lines.join("\n")}\n`)
    await mongoose.disconnect()
}

main().catch(async (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    await mongoose.disconnect().catch(() => undefined)
    process.exit(1)
})
