import type { Types } from "mongoose"
import { Appointment, type IAppointment } from "@/lib/db/models/Appointment"
import { Task } from "@/lib/db/models/Task"
import type { CompanyContext } from "@/lib/auth/context"
import type { AgendaView } from "../constants"
import type { ClientNextStepDto } from "../types"
import { agendaVisibilityFilter, effectiveAgendaView } from "./agenda-access"
import { appointmentTypeMap } from "./appointment-type-service"

/**
 * Tarefas e compromissos na Minha carteira (issue #89). Contam os itens que a pessoa vê: na visão
 * "Minha", os dela; na "Da equipe", os de qualquer responsável do escopo. Sem `agenda.own`, nada conta.
 */

async function visibility(ctx: CompanyContext, visao: AgendaView): Promise<Record<string, unknown> | null> {
    if (!ctx.can("agenda.own")) return null
    return agendaVisibilityFilter(ctx, await effectiveAgendaView(ctx, visao))
}

/** Clientes com tarefa atrasada (aberta, prazo antes de hoje). */
export async function clientsWithOverdueTasks(ctx: CompanyContext, visao: AgendaView, today: string): Promise<Types.ObjectId[]> {
    const filter = await visibility(ctx, visao)
    if (!filter) return []
    const tasks = await Task.find({ $and: [filter, { status: "aberta", prazo: { $lt: today } }] }).select("clientId").lean()
    const unique = new Map(tasks.map((task) => [String(task.clientId), task.clientId as Types.ObjectId]))
    return [...unique.values()]
}

/** Próximo passo de cada cliente da página; `null` sem a permissão. */
export async function clientNextSteps(ctx: CompanyContext, visao: AgendaView, clientIds: readonly Types.ObjectId[], today: string, now: Date): Promise<Map<string, ClientNextStepDto> | null> {
    const filter = await visibility(ctx, visao)
    if (!filter) return null
    const result = new Map<string, ClientNextStepDto>(clientIds.map((id) => [String(id), { compromisso: null, tarefasAbertas: 0, tarefaAtrasada: false }]))
    if (!clientIds.length) return result
    const ofClients = { clientId: { $in: [...clientIds] } }
    const [tasks, appointments, types] = await Promise.all([
        Task.find({ $and: [filter, ofClients, { status: "aberta" }] }).select("clientId prazo").lean(),
        Appointment.find({ $and: [filter, ofClients, { status: "agendado", fimEm: { $gte: now } }] })
            .select("clientId tipo data inicio inicioEm")
            .sort({ inicioEm: 1 })
            .lean() as Promise<IAppointment[]>,
        appointmentTypeMap(ctx.companyId),
    ])
    for (const task of tasks) {
        const step = result.get(String(task.clientId))
        if (!step) continue
        step.tarefasAbertas += 1
        if ((task.prazo as string) < today) step.tarefaAtrasada = true
    }
    for (const item of appointments) {
        const step = result.get(String(item.clientId))
        if (!step || step.compromisso) continue
        const type = types.get(item.tipo)
        step.compromisso = { tipoNome: type?.nome ?? "Compromisso", cor: type?.cor ?? "cinza", data: item.data, inicio: item.inicio }
    }
    return result
}
