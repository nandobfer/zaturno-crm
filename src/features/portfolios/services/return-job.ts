import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Company } from "@/lib/db/models/Company"
import { Conversation } from "@/lib/db/models/Conversation"
import { Message } from "@/lib/db/models/Message"
import { Task } from "@/lib/db/models/Task"
import { loggerFor } from "@/lib/logger"
import { reassignOpenLeads, setClientSeller, SYSTEM_ACTOR } from "@/features/conversations/services/portfolio-effects"
import { contactReference, daysUntilReturn, returnFilter, warningFilter, type ReturnSettings } from "../utils/return-rule"
import { activeCoveragesByTitular } from "./portfolio-badges"
import { branchManagers } from "./portfolios-access"
import { notifyReturnWarning, publishPortfoliosChanged } from "./events"
import { getReturnSettings } from "./settings-service"
import { releaseConversations } from "./release-conversations"
import { runSaleTrials } from "./sale-trial-job"

/**
 * Rotina diária da Devolução ao Bolsão (`carteira-devolucao-bolsao`, issue #88), por empresa com a regra
 * ligada:
 * 1. referência inicial: clientes com dono e sem `carteiraContatoEm` recebem o último contato real
 *    (mensagem de uma pessoa, tarefa concluída, última compra) ou a entrada na carteira atual, o mais
 *    recente; sem nenhuma data, a data de hoje (piso da ativação). A referência nunca fica antes do
 *    início da janela de aviso (hoje − (X − Y)): quem tem histórico antigo é avisado nesta execução e só
 *    volta ao Bolsão Y dias depois, nunca sem aviso;
 * 2. aviso: quem entrou na janela (X − Y dias) recebe a marca `carteiraAviso`, e o dono, o provisório e
 *    os gerentes da filial recebem "{cliente} volta ao Bolsão em {Y} dias sem contato";
 * 3. devolução: quem passou de X dias volta ao Bolsão ("Voltou ao Bolsão por {X} dias sem contato"), os
 *    leads em andamento ficam sem responsável e as conversas com o ex-dono vão ao Bolsão.
 * Antes, em toda empresa, o Prazo para vender cliente do Bolsão (`sale-trial-job.ts`, issue #245).
 * Em lotes, com orçamento de tempo (a próxima execução continua).
 */

const BATCH = 200
const TIME_BUDGET_MS = 45_000

type BaseRow = { _id: Types.ObjectId; vendedorId: Types.ObjectId | null; ultimaCompraEm?: Date | null; carteiraHistorico?: Array<{ para?: Types.ObjectId | null; em: Date }> }

const maxDate = (...dates: Array<Date | null | undefined>) => dates.reduce<Date | null>((max, date) => (date && (!max || date > max) ? date : max), null)

/** Início da janela de aviso: a referência mais antiga que a primeira execução grava. */
export const warningWindowStart = (settings: ReturnSettings, now: Date) => new Date(now.getTime() - (settings.diasSemContato - settings.diasAviso) * 86_400_000)

/**
 * Referência inicial (pura; testada): último contato real, última compra ou entrada na carteira atual, o
 * mais recente, com piso no início da janela de aviso (`floor`); sem nenhuma data, `now`.
 */
export function baselineContact(input: {
    vendedorId: string
    ultimaMensagemEm?: Date | null
    ultimaTarefaEm?: Date | null
    historico?: ReadonlyArray<{ para?: { toString(): string } | null; em: Date }>
    ultimaCompraEm?: Date | null
    now: Date
    floor: Date
}): Date {
    const entrada = [...(input.historico ?? [])].reverse().find((entry) => entry.para && entry.para.toString() === input.vendedorId)?.em ?? null
    const real = maxDate(input.ultimaMensagemEm, input.ultimaTarefaEm, entrada, input.ultimaCompraEm)
    return real ? maxDate(real, input.floor)! : input.now
}

async function baselineBatch(companyId: Types.ObjectId, rows: BaseRow[], settings: ReturnSettings, now: Date): Promise<void> {
    const floor = warningWindowStart(settings, now)
    const clientIds = rows.map((row) => row._id)
    const conversations = await Conversation.find({ companyId, clientId: { $in: clientIds } }).select("_id clientId").lean()
    const clientOf = new Map(conversations.map((conversation) => [String(conversation._id), String(conversation.clientId)]))
    const [messages, tasks] = await Promise.all([
        conversations.length
            ? (Message.aggregate([
                  { $match: { companyId, conversationId: { $in: conversations.map((conversation) => conversation._id) }, direcao: "saida", autor: "usuario" } },
                  { $group: { _id: "$conversationId", em: { $max: "$enviadaEm" } } },
              ]) as Promise<Array<{ _id: Types.ObjectId; em: Date }>>)
            : Promise.resolve([]),
        Task.aggregate([{ $match: { companyId, clientId: { $in: clientIds }, status: "concluida" } }, { $group: { _id: "$clientId", em: { $max: "$concluidaEm" } } }]) as Promise<Array<{ _id: Types.ObjectId; em: Date }>>,
    ])
    const lastMessage = new Map<string, Date>()
    for (const row of messages) {
        const clientId = clientOf.get(String(row._id))
        if (clientId && row.em) lastMessage.set(clientId, maxDate(lastMessage.get(clientId), new Date(row.em))!)
    }
    const lastTask = new Map(tasks.filter((row) => row.em).map((row) => [String(row._id), new Date(row.em)]))
    await Client.bulkWrite(
        rows.map((row) => ({
            updateOne: {
                filter: { _id: row._id, companyId, carteiraContatoEm: null },
                update: {
                    $set: {
                        carteiraContatoEm: baselineContact({
                            vendedorId: String(row.vendedorId),
                            ultimaMensagemEm: lastMessage.get(String(row._id)),
                            ultimaTarefaEm: lastTask.get(String(row._id)),
                            historico: row.carteiraHistorico,
                            ultimaCompraEm: row.ultimaCompraEm ?? null,
                            now,
                            floor,
                        }),
                    },
                },
            },
        })),
    )
}

async function computeBaselines(companyId: Types.ObjectId, settings: ReturnSettings, now: Date, deadline: number): Promise<number> {
    let total = 0
    while (Date.now() < deadline) {
        const rows = (await Client.find({ companyId, vendedorId: { $ne: null }, carteiraContatoEm: null }).select("_id vendedorId ultimaCompraEm carteiraHistorico").limit(BATCH).lean()) as BaseRow[]
        if (!rows.length) break
        await baselineBatch(companyId, rows, settings, now)
        total += rows.length
        if (rows.length < BATCH) break
    }
    return total
}

type WarnRow = { _id: Types.ObjectId; razaoSocial: string; nomeFantasia?: string | null; filialId: Types.ObjectId | null; vendedorId: Types.ObjectId | null; carteiraContatoEm?: Date | null; ultimaCompraEm?: Date | null }

async function sendWarnings(companyId: Types.ObjectId, settings: ReturnSettings, now: Date, deadline: number): Promise<number> {
    const warning = warningFilter(settings, now)
    const returning = returnFilter(settings, now)
    if (!warning || !returning) return 0
    const id = String(companyId)
    const managersByBranch = new Map<string, Promise<string[]>>()
    const managersOf = (filialId: string | null) => {
        const key = filialId ?? "-"
        if (!managersByBranch.has(key)) managersByBranch.set(key, branchManagers(id, filialId))
        return managersByBranch.get(key)!
    }
    const perUser = new Map<string, { total: number; clienteNome: string; dias: number }>()
    let total = 0
    while (Date.now() < deadline) {
        const rows = (await Client.find({ $and: [{ companyId, vendedorId: { $ne: null }, carteiraAviso: null }, warning, { $nor: [returning] }] })
            .select("_id razaoSocial nomeFantasia filialId vendedorId carteiraContatoEm ultimaCompraEm")
            .limit(BATCH)
            .lean()) as WarnRow[]
        if (!rows.length) break
        const coverages = await activeCoveragesByTitular(id, rows.map((row) => String(row.vendedorId)), now)
        for (const row of rows) {
            const dias = daysUntilReturn(contactReference(row.carteiraContatoEm, row.ultimaCompraEm), settings, now) ?? settings.diasAviso
            const marked = await Client.updateOne({ _id: row._id, companyId, carteiraAviso: null }, { $set: { carteiraAviso: { em: now, dias } } })
            if (!marked.modifiedCount) continue
            total += 1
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
    for (const [userId, payload] of perUser) await notifyReturnWarning(id, userId, payload)
    return total
}

async function returnClients(companyId: Types.ObjectId, settings: ReturnSettings, now: Date, deadline: number): Promise<number> {
    const returning = returnFilter(settings, now)
    if (!returning) return 0
    const id = String(companyId)
    const branches = new Set<string | null>()
    let total = 0
    const skipped: Types.ObjectId[] = []
    while (Date.now() < deadline) {
        const rows = (await Client.find({ $and: [{ companyId, vendedorId: { $ne: null }, _id: { $nin: skipped } }, returning] })
            .select("_id filialId vendedorId")
            .limit(BATCH)
            .lean()) as WarnRow[]
        if (!rows.length) break
        const coverages = await activeCoveragesByTitular(id, rows.map((row) => String(row.vendedorId)), now)
        for (const row of rows) {
            const owner = String(row.vendedorId)
            const changed = await setClientSeller(id, row._id, null, SYSTEM_ACTOR, "sem_contato", { dias: settings.diasSemContato })
            if (!changed) {
                skipped.push(row._id)
                continue
            }
            total += 1
            branches.add(row.filialId ? String(row.filialId) : null)
            await reassignOpenLeads(id, { clientId: row._id, contactId: null }, null, SYSTEM_ACTOR)
            await releaseConversations(companyId, row._id, "sem_contato", [owner, ...(coverages.get(owner) ? [coverages.get(owner)!.provisorioId] : [])])
        }
        if (rows.length < BATCH) break
    }
    for (const filialId of branches) await publishPortfoliosChanged(id, filialId, "devolucao")
    return total
}

export async function runReturnToBolsao(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const companies = await Company.find({ ativa: true }).select("_id").lean()
    let baselines = 0
    let warned = 0
    let returned = 0
    let trialWarned = 0
    let trialReturned = 0
    for (const company of companies) {
        if (Date.now() >= deadline) break
        const companyId = company._id as Types.ObjectId
        // Prazo para vender cliente do Bolsão (issue #245): roda mesmo com a devolução desligada.
        try {
            const trials = await runSaleTrials(companyId, now, deadline)
            trialReturned += trials.returned
            trialWarned += trials.warned
        } catch (error) {
            loggerFor({ companyId: String(companyId) }).error({ err: error }, "[carteira] Falha no prazo para vender cliente do Bolsão")
        }
        const settings = await getReturnSettings(String(companyId))
        if (!settings.ativa) continue
        try {
            baselines += await computeBaselines(companyId, settings, now, deadline)
            returned += await returnClients(companyId, settings, now, deadline)
            warned += await sendWarnings(companyId, settings, now, deadline)
        } catch (error) {
            loggerFor({ companyId: String(companyId) }).error({ err: error }, "[carteira] Falha na Devolução ao Bolsão")
        }
    }
    return `Referências: ${baselines}; avisos: ${warned}; devolvidos ao Bolsão: ${returned}; sem venda — avisos: ${trialWarned}, devolvidos: ${trialReturned}`
}
