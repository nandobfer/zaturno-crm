import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { ClientPurchase } from "@/lib/db/models/ClientPurchase"
import { Company } from "@/lib/db/models/Company"
import { PortfolioSettings } from "@/lib/db/models/PortfolioSettings"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { companyAllChannel, companyBranchChannel, publishToChannels } from "@/lib/pusher/channels"
import { windowStart } from "@/features/classificador/engine/scoring"
import { CLIENTS_IMPORTANCE_EVENT, IMPORTANCE_DEFAULTS, IMPORTANCE_LEVELS, IMPORTANCE_RANK, IMPORTANCE_WINDOW_MONTHS, type ImportanceLevel } from "../constants"
import { classifyImportance, roundMoney, type ImportanceCuts } from "../engine/importance"

/**
 * Cálculo da Importância do cliente (issue #87) — SOMENTE servidor.
 *
 * Faturamento de 12 meses de cada cliente:
 * - o total informado pela fonte (`totalCompra12m`: o campo `faturamento12m` da API de entrada);
 * - senão, a soma das compras guardadas pelas conversões no CRM (`client_purchases` origem `crm`, 12 meses).
 *
 * A Importância compara o cliente com TODOS os clientes da empresa (`classifyImportance`). Grava só o que
 * mudou e avisa as telas (`clients-importance-updated`).
 */

const BULK_CHUNK = 1000

export interface ImportanceSettings extends ImportanceCuts {
    atrasadasPrimeiro: boolean
}

export async function getImportanceSettings(companyId: string): Promise<ImportanceSettings> {
    await dbConnect()
    const stored = (await PortfolioSettings.findOne({ companyId: new Types.ObjectId(companyId) }).select("importancia").lean())?.importancia
    if (!stored) return { ...IMPORTANCE_DEFAULTS }
    return {
        corteAlta: stored.corteAlta ?? IMPORTANCE_DEFAULTS.corteAlta,
        corteMedia: stored.corteMedia ?? IMPORTANCE_DEFAULTS.corteMedia,
        atrasadasPrimeiro: stored.atrasadasPrimeiro ?? IMPORTANCE_DEFAULTS.atrasadasPrimeiro,
    }
}

/** Faturamento de 12 meses: total da fonte, senão a soma do CRM. */
export function revenueOf(sourceTotal: number | null | undefined, crmTotal: number | undefined): number {
    if (sourceTotal !== null && sourceTotal !== undefined) return roundMoney(Math.max(0, sourceTotal))
    return roundMoney(Math.max(0, crmTotal ?? 0))
}

export type ImportanceDistribution = Record<ImportanceLevel, number>

export interface ImportanceResult {
    clientes: number
    atualizados: number
    distribuicao: ImportanceDistribution
}

/** Clientes da empresa em cada nível (cliente ainda sem cálculo conta como Sem compra). */
export async function importanceDistribution(companyId: string): Promise<ImportanceDistribution> {
    await dbConnect()
    const rows = (await Client.aggregate([{ $match: { companyId: new Types.ObjectId(companyId) } }, { $group: { _id: "$importancia.nivel", total: { $sum: 1 } } }])) as Array<{ _id: string | null; total: number }>
    const result = Object.fromEntries(IMPORTANCE_LEVELS.map((level) => [level, 0])) as ImportanceDistribution
    for (const row of rows) {
        const level = (IMPORTANCE_LEVELS as readonly string[]).includes(row._id ?? "") ? (row._id as ImportanceLevel) : "sem_compra"
        result[level] += row.total
    }
    return result
}

async function publishImportanceUpdated(companyId: string): Promise<void> {
    const branches = (await Branch.find({ companyId: new Types.ObjectId(companyId) }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>
    await publishToChannels([companyAllChannel(companyId), ...branches.map((branch) => companyBranchChannel(companyId, String(branch._id)))], CLIENTS_IMPORTANCE_EVENT, {}, companyId)
}

type StoredClient = { _id: Types.ObjectId; totalCompra12m?: number | null; importancia?: { nivel?: string; faturamento12m?: number } | null }

/** Recalcula a Importância de todos os clientes da empresa (com os cortes gravados, ou os informados). */
export async function recalculateCompanyImportance(companyId: string, now: Date = new Date(), cuts?: ImportanceCuts): Promise<ImportanceResult> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const [settings, clients, crm] = await Promise.all([
        cuts ? Promise.resolve(cuts) : getImportanceSettings(companyId),
        Client.find({ companyId: id }).select("_id totalCompra12m importancia").lean() as Promise<StoredClient[]>,
        ClientPurchase.aggregate([
            { $match: { companyId: id, origem: "crm", data: { $gte: windowStart(now, IMPORTANCE_WINDOW_MONTHS), $lte: now } } },
            { $group: { _id: "$clientId", total: { $sum: "$valor" } } },
        ]) as Promise<Array<{ _id: Types.ObjectId; total: number }>>,
    ])
    const crmByClient = new Map(crm.map((row) => [String(row._id), row.total]))
    const revenue = new Map(clients.map((client) => [String(client._id), revenueOf(client.totalCompra12m, crmByClient.get(String(client._id)))]))
    const levels = classifyImportance(
        [...revenue].map(([clientId, valor]) => ({ id: clientId, valor })),
        { corteAlta: settings.corteAlta, corteMedia: settings.corteMedia },
    )

    const distribuicao = Object.fromEntries(IMPORTANCE_LEVELS.map((level) => [level, 0])) as ImportanceDistribution
    const ops: object[] = []
    for (const client of clients) {
        const clientId = String(client._id)
        const nivel = levels.get(clientId) ?? "sem_compra"
        const faturamento12m = revenue.get(clientId) ?? 0
        distribuicao[nivel] += 1
        if (client.importancia?.nivel === nivel && (client.importancia.faturamento12m ?? 0) === faturamento12m) continue
        ops.push({
            updateOne: {
                filter: { _id: client._id, companyId: id },
                update: { $set: { importancia: { nivel, ordem: IMPORTANCE_RANK[nivel], faturamento12m, calculadaEm: now } } },
            },
        })
    }
    for (let index = 0; index < ops.length; index += BULK_CHUNK) await Client.bulkWrite(ops.slice(index, index + BULK_CHUNK) as never, { ordered: false })
    loggerFor({ companyId }).info({ clientes: clients.length, atualizados: ops.length, distribuicao, cortes: settings }, "[carteira] Importância dos clientes calculada")
    if (ops.length) await publishImportanceUpdated(companyId)
    return { clientes: clients.length, atualizados: ops.length, distribuicao }
}

/** Recalcula depois da resposta (conversão, sincronização da fonte). Nunca lança. */
export function scheduleImportanceRecalc(companyId: string): void {
    runAfterResponse("carteira-importancia", async () => {
        try {
            await recalculateCompanyImportance(companyId)
        } catch (error) {
            loggerFor({ companyId }).error({ err: error }, "[carteira] Falha ao recalcular a Importância dos clientes")
        }
    })
}

/** Rotina diária dos Crons: recalcula a Importância de todas as empresas ativas. */
export async function recalculateAllCompanies(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const companies = (await Company.find({ ativa: true }).select("_id nome").lean()) as Array<{ _id: Types.ObjectId; nome: string }>
    const lines: string[] = []
    const failures: string[] = []
    for (const company of companies) {
        try {
            const result = await recalculateCompanyImportance(String(company._id), now)
            lines.push(`${company.nome}: ${result.clientes} cliente(s), ${result.atualizados} atualizado(s)`)
        } catch (error) {
            failures.push(`${company.nome}: ${error instanceof Error ? error.message : String(error)}`)
        }
    }
    if (failures.length) throw new Error(`Falha em ${failures.length} empresa(s): ${failures.join(" · ")}${lines.length ? ` | OK: ${lines.join(" · ")}` : ""}`)
    return lines.join(" · ") || "Nenhuma empresa ativa"
}
