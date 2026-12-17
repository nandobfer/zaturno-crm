/**
 * Auditoria das ações de UMA conversa do Agente Assistente (ZC-88, roteiro de medição): lista os eventos de
 * `audit_logs` com `origem.sessaoId` igual à conversa, com empresa, entidade, ação, ferramenta, data e os valores
 * anterior e novo. A tela de Auditoria filtra só pelo canal ("via Assistente") e não mostra a conversa; este script é o
 * jeito de provar que uma mutação veio da execução medida. Só lê o banco.
 *
 *   npx tsx scripts/assistant-audit-by-session.ts --conversas 10 [--email admin@empresa.com]
 *   npx tsx scripts/assistant-audit-by-session.ts --sessao <id da conversa> [--empresa <slug> | --empresa-id <id>] \
 *     [--entidade <Entidade>] [--desde 2026-12-18T10:00:00-03:00] [--mongohost 127.0.0.1]
 *
 * `--conversas N` lista as N conversas mais recentes (de quem tem o e-mail, se informado) com id, título e horários:
 * é de onde sai o id da conversa de cada modo (a tela não mostra). Requer MONGODB_URI (lido do .env). --mongohost
 * troca só o host (rodar fora do Docker). `--empresa` é sempre o slug (mesmo que pareça um id) e `--empresa-id` é
 * sempre o id.
 */
import "dotenv/config"
import mongoose from "mongoose"
import { replaceMongoHost } from "../src/features/users/services/bootstrap-admin"
import { auditCompanyId } from "./lib/audit-company-filter"
import { parseArgs } from "./lib/parse-args"

const isObjectId = (value: string) => /^[a-f0-9]{24}$/i.test(value)

async function companyIdBySlug(slug: string): Promise<string | null> {
    const company = await mongoose.connection.collection("companies").findOne({ slug }, { projection: { _id: 1 } })
    return company ? String(company._id) : null
}

async function listSessions(limit: number, email?: string) {
    const filter: Record<string, unknown> = {}
    if (email) {
        const user = await mongoose.connection.collection("users").findOne({ email: email.trim().toLowerCase() }, { projection: { _id: 1 } })
        if (!user) throw new Error(`Usuário não encontrado: ${email}`)
        filter.userId = user._id
    }
    const rows = await mongoose.connection
        .collection("assistant_sessions")
        .find(filter, { projection: { title: 1, createdAt: 1, lastMessageAt: 1, messageCount: 1 } })
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray()
    for (const row of rows) process.stdout.write(`${String(row._id)} · criada ${new Date(row.createdAt as Date).toISOString()} · última ${new Date(row.lastMessageAt as Date).toISOString()} · ${row.messageCount ?? 0} mensagens · ${row.title || "(sem título)"}\n`)
}

async function main() {
    const args = parseArgs(process.argv.slice(2))
    const uri = process.env.MONGODB_URI
    if (!uri) throw new Error("Defina MONGODB_URI no .env")
    // Filtro pedido e vazio é erro, nunca consulta sem o filtro (a empresa é conferida em `auditCompanyId`).
    for (const name of ["sessao", "entidade", "desde", "email"]) if (args[name] !== undefined && !args[name]!.trim()) throw new Error(`--${name} foi informado sem valor.`)
    if (args.sessao === undefined && args.conversas === undefined) throw new Error("Informe --sessao <id da conversa> ou --conversas <quantidade>")
    await mongoose.connect(args.mongohost ? replaceMongoHost(uri, args.mongohost) : uri)
    if (args.sessao === undefined) {
        await listSessions(Number(args.conversas) || 10, args.email)
        await mongoose.disconnect()
        return
    }
    const sessao = args.sessao.trim()
    // Valida a empresa antes de consultar: opção de empresa vazia aborta aqui, sem listar nada.
    const companyId = await auditCompanyId(args, companyIdBySlug)
    const filter: Record<string, unknown> = {
        "origem.canal": "assistente",
        "origem.sessaoId": { $in: [sessao, ...(isObjectId(sessao) ? [new mongoose.Types.ObjectId(sessao)] : [])] },
    }
    if (companyId) filter.companyId = new mongoose.Types.ObjectId(companyId)
    if (args.entidade) filter.entidade = args.entidade.trim()
    if (args.desde) {
        const since = new Date(args.desde)
        if (Number.isNaN(since.getTime())) throw new Error(`Data inválida em --desde: ${args.desde}`)
        filter.timestamp = { $gte: since }
    }
    const rows = await mongoose.connection
        .collection("audit_logs")
        .find(filter, { projection: { timestamp: 1, companyId: 1, entidade: 1, entidadeId: 1, acao: 1, origem: 1, dadosAnteriores: 1, dadosNovos: 1 } })
        .sort({ timestamp: 1 })
        .toArray()
    if (rows.length === 0) {
        process.stdout.write("Nenhum evento de auditoria desta conversa com esses filtros.\n")
    } else {
        for (const row of rows) {
            const origem = (row.origem ?? {}) as { ferramenta?: string }
            process.stdout.write(
                [
                    `${new Date(row.timestamp as Date).toISOString()} · ${row.acao} ${row.entidade} ${row.entidadeId} · empresa ${row.companyId ?? "—"} · ferramenta ${origem.ferramenta ?? "—"}`,
                    `  antes: ${JSON.stringify(row.dadosAnteriores ?? null)}`,
                    `  depois: ${JSON.stringify(row.dadosNovos ?? null)}`,
                    "",
                ].join("\n"),
            )
        }
    }
    await mongoose.disconnect()
}

main().catch(async (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    await mongoose.disconnect().catch(() => undefined)
    process.exit(1)
})
