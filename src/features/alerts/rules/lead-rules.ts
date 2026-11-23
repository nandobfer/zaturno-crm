import { Types } from "mongoose"
import { Lead } from "@/lib/db/models/Lead"
import { Task } from "@/lib/db/models/Task"
import { Appointment } from "@/lib/db/models/Appointment"
import { labelOf } from "@/features/funnel/board"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { brDateTime, brDayMonth, plural } from "../utils/alert-time"
import { leadNames } from "./names"
import { RULE_LIMIT, idOf, type AlertOccurrence, type RuleContext } from "./types"

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

const LEAD_FIELDS = { clientId: 1, contactId: 1, filialId: 1, etapa: 1, responsavelId: 1, ultimaMovimentacaoEm: 1, ultimaAtribuicaoEm: 1, createdAt: 1 } as const

const leadRef = (lead: { _id: Types.ObjectId; clientId?: Types.ObjectId | null }) => ({ tipo: "lead" as const, id: String(lead._id), clientId: idOf(lead.clientId), leadId: String(lead._id) })

const latest = (...dates: Array<Date | null | undefined>): Date => new Date(Math.max(...dates.filter((date): date is Date => !!date).map((date) => new Date(date).getTime())))

/**
 * Lead sem responsável: lead aberto sem responsável há mais de N horas desde a entrada (ou desde que
 * perdeu o responsável, se depois da entrada). Ocorrência = lead + início da falta de dono.
 */
export async function unassignedLeads({ companyId, prazo: horas, now }: RuleContext): Promise<AlertOccurrence[]> {
    const cutoff = new Date(now.getTime() - horas * HOUR)
    const leads = await Lead.find({ companyId, ...OPEN_LEAD_FILTER, responsavelId: null, createdAt: { $lt: cutoff } })
        .select(LEAD_FIELDS)
        .sort({ _id: 1 })
        .limit(RULE_LIMIT)
        .lean()
    const due = leads.map((lead) => ({ lead, desde: latest(lead.createdAt, lead.ultimaAtribuicaoEm) })).filter(({ desde }) => desde < cutoff)
    const nameOf = await leadNames(companyId, due.map(({ lead }) => lead))
    return due.map(({ lead, desde }) => ({
        chave: `${lead._id}:${desde.toISOString()}`,
        responsavelId: null,
        filialId: idOf(lead.filialId),
        ref: leadRef(lead),
        titulo: nameOf(lead),
        porque:
            lead.createdAt && desde.getTime() === new Date(lead.createdAt).getTime()
                ? `O lead entrou no funil em ${brDateTime(desde)} e está sem responsável há mais de ${plural(horas, "hora", "horas")}.`
                : `O lead ficou sem responsável em ${brDateTime(desde)} e continua assim há mais de ${plural(horas, "hora", "horas")}.`,
        problemaDesde: desde,
    }))
}

/** Lead parado na etapa: lead aberto, com responsável, sem mudar de etapa há N dias. Ocorrência = lead + última mudança. */
export async function stalledLeads({ companyId, prazo: dias, now }: RuleContext): Promise<AlertOccurrence[]> {
    const cutoff = new Date(now.getTime() - dias * DAY)
    const leads = await Lead.find({ companyId, ...OPEN_LEAD_FILTER, responsavelId: { $ne: null }, ultimaMovimentacaoEm: { $lt: cutoff } })
        .select(LEAD_FIELDS)
        .sort({ _id: 1 })
        .limit(RULE_LIMIT)
        .lean()
    const [nameOf, board] = await Promise.all([leadNames(companyId, leads), leads.length ? getFunnelBoard(String(companyId)) : undefined])
    return leads.map((lead) => ({
        chave: `${lead._id}:${new Date(lead.ultimaMovimentacaoEm).toISOString()}`,
        responsavelId: idOf(lead.responsavelId),
        filialId: idOf(lead.filialId),
        ref: leadRef(lead),
        titulo: nameOf(lead),
        porque: `O lead está na etapa ${labelOf(board, lead.etapa)} desde ${brDayMonth(lead.ultimaMovimentacaoEm)} e não mudou de etapa em ${plural(dias, "dia", "dias")}.`,
        problemaDesde: new Date(lead.ultimaMovimentacaoEm),
    }))
}

/**
 * Sem próxima ação: lead aberto, com responsável, sem tarefa aberta nem compromisso agendado (que ainda
 * não terminou) para o cliente, há N dias contados da entrada do lead ou da última atividade concluída,
 * cancelada ou já realizada. Ocorrência = lead + essa data de base.
 */
export async function leadsWithoutNextAction({ companyId, prazo: dias, now }: RuleContext): Promise<AlertOccurrence[]> {
    const cutoff = new Date(now.getTime() - dias * DAY)
    // Lead sem cliente fica de fora: tarefa e compromisso exigem cliente, então o alerta não teria como fechar.
    const leads = await Lead.find({ companyId, ...OPEN_LEAD_FILTER, responsavelId: { $ne: null }, clientId: { $ne: null }, createdAt: { $lt: cutoff } })
        .select(LEAD_FIELDS)
        .sort({ _id: 1 })
        .limit(RULE_LIMIT)
        .lean()
    if (!leads.length) return []
    const clientIds = [...new Set(leads.flatMap((lead) => (lead.clientId ? [String(lead.clientId)] : [])))].map((id) => new Types.ObjectId(id))
    const company = new Types.ObjectId(companyId)
    const [tasks, appointments] = await Promise.all([
        Task.aggregate<{ _id: Types.ObjectId; aberta: number; ultima: Date | null }>([
            { $match: { companyId: company, clientId: { $in: clientIds } } },
            { $group: { _id: "$clientId", aberta: { $sum: { $cond: [{ $eq: ["$status", "aberta"] }, 1, 0] } }, ultima: { $max: { $cond: [{ $ne: ["$status", "aberta"] }, { $ifNull: ["$concluidaEm", { $max: "$historico.em" }] }, null] } } } },
        ]),
        Appointment.aggregate<{ _id: Types.ObjectId; futuro: number; ultima: Date | null }>([
            { $match: { companyId: company, clientId: { $in: clientIds } } },
            {
                $group: {
                    _id: "$clientId",
                    futuro: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "agendado"] }, { $gte: ["$fimEm", now] }] }, 1, 0] } },
                    ultima: { $max: { $cond: [{ $eq: ["$status", "agendado"] }, { $cond: [{ $lt: ["$fimEm", now] }, "$fimEm", null] }, { $max: "$historico.em" }] } },
                },
            },
        ]),
    ])
    const activity = new Map<string, { pendente: boolean; ultima: Date | null }>()
    for (const row of [...tasks.map((item) => ({ id: String(item._id), pendente: item.aberta > 0, ultima: item.ultima })), ...appointments.map((item) => ({ id: String(item._id), pendente: item.futuro > 0, ultima: item.ultima }))]) {
        const current = activity.get(row.id)
        activity.set(row.id, { pendente: (current?.pendente ?? false) || row.pendente, ultima: current?.ultima && row.ultima ? latest(current.ultima, row.ultima) : (current?.ultima ?? row.ultima) })
    }
    const due = leads.flatMap((lead) => {
        const info = lead.clientId ? activity.get(String(lead.clientId)) : undefined
        if (info?.pendente) return []
        const desde = latest(lead.createdAt, info?.ultima)
        return desde < cutoff ? [{ lead, desde, porAtividade: !!info?.ultima && desde.getTime() === new Date(info.ultima).getTime() }] : []
    })
    const nameOf = await leadNames(companyId, due.map(({ lead }) => lead))
    return due.map(({ lead, desde, porAtividade }) => ({
        chave: `${lead._id}:${desde.toISOString()}`,
        responsavelId: idOf(lead.responsavelId),
        filialId: idOf(lead.filialId),
        ref: leadRef(lead),
        titulo: nameOf(lead),
        porque: porAtividade
            ? `A última atividade do lead terminou em ${brDayMonth(desde)} e não há tarefa nem compromisso agendado há mais de ${plural(dias, "dia", "dias")}.`
            : `O lead entrou no funil em ${brDayMonth(desde)} e não tem tarefa nem compromisso agendado há mais de ${plural(dias, "dia", "dias")}.`,
        problemaDesde: desde,
    }))
}
