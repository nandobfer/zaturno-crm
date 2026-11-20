import type { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { reassignOpenLeads, setClientSeller, SYSTEM_ACTOR } from "@/features/conversations/services/portfolio-effects"
import { saleTrialDaysLeft, saleTrialWarningFrom } from "../utils/sale-trial"
import { activeCoveragesByTitular } from "./portfolio-badges"
import { branchManagers } from "./portfolios-access"
import { notifyReturnWarning, publishPortfoliosChanged } from "./events"
import { releaseConversations } from "./release-conversations"

/**
 * Prazo para vender cliente do Bolsão (issue #245), passo da rotina diária da carteira
 * (`carteira-devolucao-bolsao`), por empresa. Age sobre os prazos já gravados (`Client.carteiraTeste`),
 * mesmo com a regra desligada depois: desligar só impede novas entradas.
 * 1. volta: prazo vencido sem venda → Bolsão "Voltou de {nome} sem venda em {N} dias", histórico "Voltou ao
 *    Bolsão sem venda em {N} dias", leads em andamento sem responsável e conversas da ex-dona ao Bolsão;
 * 2. aviso: dentro dos dias de aviso e ainda sem aviso → a dona (e o provisório) e os gerentes da filial
 *    recebem "{cliente} volta ao Bolsão em {n} dias se não houver venda".
 * Em lotes, com o orçamento de tempo da rotina (a próxima execução continua).
 */

const BATCH = 200

type TrialRow = {
    _id: Types.ObjectId
    razaoSocial: string
    nomeFantasia?: string | null
    filialId: Types.ObjectId | null
    vendedorId: Types.ObjectId | null
    carteiraTeste?: { ate: Date; dias: number; diasAviso: number } | null
}

const TRIAL_FIELDS = "_id razaoSocial nomeFantasia filialId vendedorId carteiraTeste"

async function returnExpired(companyId: Types.ObjectId, now: Date, deadline: number): Promise<number> {
    const id = String(companyId)
    const branches = new Set<string | null>()
    const skipped: Types.ObjectId[] = []
    let total = 0
    while (Date.now() < deadline) {
        const rows = (await Client.find({ companyId, vendedorId: { $ne: null }, "carteiraTeste.ate": { $lte: now }, _id: { $nin: skipped } })
            .select(TRIAL_FIELDS)
            .limit(BATCH)
            .lean()) as TrialRow[]
        if (!rows.length) break
        const coverages = await activeCoveragesByTitular(id, rows.map((row) => String(row.vendedorId)), now)
        for (const row of rows) {
            const owner = String(row.vendedorId)
            const changed = await setClientSeller(id, row._id, null, SYSTEM_ACTOR, "sem_venda", { dias: row.carteiraTeste?.dias })
            if (!changed) {
                skipped.push(row._id)
                continue
            }
            total += 1
            branches.add(row.filialId ? String(row.filialId) : null)
            await reassignOpenLeads(id, { clientId: row._id, contactId: null }, null, SYSTEM_ACTOR)
            await releaseConversations(companyId, row._id, "sem_venda", [owner, ...(coverages.get(owner) ? [coverages.get(owner)!.provisorioId] : [])])
        }
        if (rows.length < BATCH) break
    }
    for (const filialId of branches) await publishPortfoliosChanged(id, filialId, "devolucao")
    return total
}

async function sendWarnings(companyId: Types.ObjectId, now: Date, deadline: number): Promise<number> {
    const id = String(companyId)
    const managersByBranch = new Map<string, Promise<string[]>>()
    const managersOf = (filialId: string | null) => {
        const key = filialId ?? "-"
        if (!managersByBranch.has(key)) managersByBranch.set(key, branchManagers(id, filialId))
        return managersByBranch.get(key)!
    }
    const perUser = new Map<string, { total: number; clienteNome: string; dias: number }>()
    const skipped: Types.ObjectId[] = []
    let total = 0
    while (Date.now() < deadline) {
        const rows = (await Client.find({ companyId, vendedorId: { $ne: null }, "carteiraTeste.ate": { $gt: now }, "carteiraTeste.avisadoEm": null, _id: { $nin: skipped } })
            .select(TRIAL_FIELDS)
            .limit(BATCH)
            .lean()) as TrialRow[]
        if (!rows.length) break
        const coverages = await activeCoveragesByTitular(id, rows.map((row) => String(row.vendedorId)), now)
        for (const row of rows) {
            const trial = row.carteiraTeste
            if (!trial || saleTrialWarningFrom(trial) > now) {
                skipped.push(row._id)
                continue
            }
            const marked = await Client.updateOne({ _id: row._id, companyId, vendedorId: row.vendedorId, "carteiraTeste.avisadoEm": null }, { $set: { "carteiraTeste.avisadoEm": now } })
            if (!marked.modifiedCount) continue
            total += 1
            const dias = saleTrialDaysLeft(trial.ate, now)
            const owner = String(row.vendedorId)
            const recipients = new Set([owner, ...(coverages.get(owner) ? [coverages.get(owner)!.provisorioId] : []), ...(await managersOf(row.filialId ? String(row.filialId) : null))])
            const nome = row.nomeFantasia || row.razaoSocial
            for (const userId of recipients) {
                const current = perUser.get(userId)
                perUser.set(userId, current ? { ...current, total: current.total + 1, dias: Math.min(current.dias, dias) } : { total: 1, clienteNome: nome, dias })
            }
        }
        if (rows.length < BATCH) break
    }
    for (const [userId, payload] of perUser) await notifyReturnWarning(id, userId, { ...payload, motivo: "sem_venda" })
    return total
}

/** Devolve os vencidos e avisa os que entraram na janela de aviso. */
export async function runSaleTrials(companyId: Types.ObjectId, now: Date, deadline: number): Promise<{ returned: number; warned: number }> {
    const returned = await returnExpired(companyId, now, deadline)
    const warned = await sendWarnings(companyId, now, deadline)
    return { returned, warned }
}
