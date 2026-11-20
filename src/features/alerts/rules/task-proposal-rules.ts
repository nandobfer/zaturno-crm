import { Types } from "mongoose"
import { Task } from "@/lib/db/models/Task"
import { Proposal } from "@/lib/db/models/Proposal"
import { Message } from "@/lib/db/models/Message"
import { shiftDay } from "@/features/agenda/utils/brasilia-time"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import { responseStatusOf } from "@/features/proposals/constants"
import { brDateTime, brDayMonth, businessDeadline, plural } from "../utils/alert-time"
import { clientNames } from "./names"
import { RULE_LIMIT, idOf, type AlertOccurrence, type RuleContext } from "./types"

/**
 * Atividade vencida (D1: só tarefas): tarefa aberta cujo prazo + tolerância já passou (dias de Brasília).
 * Ocorrência = tarefa + prazo: adiar abre uma ocorrência nova.
 */
export async function overdueTasks({ companyId, prazo: tolerancia, now }: RuleContext): Promise<AlertOccurrence[]> {
    const lastDueDay = shiftDay(brasiliaDay(now), -(tolerancia + 1))
    const tasks = await Task.find({ companyId, status: "aberta", prazo: { $lte: lastDueDay } })
        .select({ titulo: 1, prazo: 1, responsavelId: 1, filialId: 1, clientId: 1, leadId: 1 })
        .sort({ _id: 1 })
        .limit(RULE_LIMIT)
        .lean()
    return tasks.map((task) => ({
        chave: `${task._id}:${task.prazo}`,
        responsavelId: idOf(task.responsavelId),
        filialId: idOf(task.filialId),
        ref: { tipo: "task", id: String(task._id), clientId: idOf(task.clientId), leadId: idOf(task.leadId) },
        titulo: task.titulo,
        porque: `A tarefa venceu em ${brDayMonth(brasiliaDayStart(task.prazo))}${tolerancia > 0 ? ` e passou da tolerância de ${plural(tolerancia, "dia", "dias")}` : ""}.`,
        problemaDesde: brasiliaDayStart(shiftDay(task.prazo, 1)),
    }))
}

// Os valores antigos (`aceita`/`recusada`) saem no `responseStatusOf`.
const ANSWERED: Array<"aprovada" | "reprovada"> = ["aprovada", "reprovada"]

/**
 * Proposta sem resposta: versão vigente (não substituída nem cancelada), sem resultado, enviada pelo
 * WhatsApp há N dias úteis, sem mensagem do cliente na conversa depois do último envio.
 * Ocorrência = proposta + último envio: reenviar abre uma ocorrência nova.
 */
export async function unansweredProposals({ companyId, prazo: dias, now }: RuleContext): Promise<AlertOccurrence[]> {
    const proposals = await Proposal.find({ companyId, substituidaEm: null, canceladaEm: null, "envios.0": { $exists: true }, "resposta.situacao": { $nin: ANSWERED } })
        .select({ numero: 1, categoria: 1, envios: 1, resposta: 1, responsavelId: 1, filialId: 1, clientId: 1, leadId: 1 })
        .sort({ _id: 1 })
        .limit(RULE_LIMIT)
        .lean()
    const due = proposals.flatMap((proposal) => {
        if (responseStatusOf(proposal.resposta?.situacao) !== "sem_resposta") return []
        const sent = (proposal.envios ?? []).filter((envio) => envio.status !== "falha")
        const last = sent.reduce<(typeof sent)[number] | null>((acc, envio) => (!acc || envio.em > acc.em ? envio : acc), null)
        if (!last || businessDeadline(new Date(last.em), dias) > now) return []
        return [{ proposal, last }]
    })
    if (!due.length) return []

    // Última mensagem do cliente por conversa, depois do envio mais antigo do lote.
    const since = new Date(Math.min(...due.map(({ last }) => new Date(last.em).getTime())))
    const inbound = await Message.aggregate<{ _id: Types.ObjectId; ultima: Date }>([
        { $match: { companyId: new Types.ObjectId(companyId), conversationId: { $in: [...new Set(due.map(({ last }) => String(last.conversationId)))].map((id) => new Types.ObjectId(id)) }, direcao: "entrada", enviadaEm: { $gt: since } } },
        { $group: { _id: "$conversationId", ultima: { $max: "$enviadaEm" } } },
    ])
    const lastInbound = new Map(inbound.map((row) => [String(row._id), new Date(row.ultima)]))
    const pending = due.filter(({ last }) => {
        const answer = lastInbound.get(String(last.conversationId))
        return !answer || answer <= new Date(last.em)
    })
    const names = await clientNames(companyId, pending.map(({ proposal }) => String(proposal.clientId)))
    return pending.map(({ proposal, last }) => ({
        chave: `${proposal._id}:${new Date(last.em).toISOString()}`,
        responsavelId: idOf(proposal.responsavelId),
        filialId: idOf(proposal.filialId),
        ref: { tipo: "proposal", id: String(proposal._id), clientId: idOf(proposal.clientId), leadId: idOf(proposal.leadId) },
        titulo: `${proposal.categoria?.titulo || "Proposta"} nº ${proposal.numero} · ${names.get(String(proposal.clientId)) ?? "Cliente"}`,
        porque: `A proposta foi enviada pelo WhatsApp em ${brDateTime(last.em)} e o cliente não respondeu em ${plural(dias, "dia útil", "dias úteis")}.`,
        problemaDesde: new Date(last.em),
    }))
}
