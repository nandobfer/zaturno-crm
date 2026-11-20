import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import type { CompanyContext } from "@/lib/auth/context"
import { brasiliaDay } from "@/features/offers/constants"
import { listAppointments } from "@/features/agenda/services/appointment-service"
import { listTasks } from "@/features/tasks/services/task-service"
import { SUMMARY_TEXT_ITEMS } from "../constants"
import type { MorningSummaryContent } from "../utils/morning-summary-text"
import { listWhoToServe } from "./who-to-serve-service"

/**
 * O dia de uma pessoa, no formato do resumo matinal (issue #90): os mesmos dados dos blocos do Meu dia —
 * compromissos de hoje, tarefas até hoje e "Quem atender hoje" —, cada bloco só com a permissão dele.
 */

/** "segunda, 27/10". */
export const summaryDayText = (day: string) => format(parseISO(day), "EEEE, dd/MM", { locale: ptBR }).replace("-feira", "")

export async function buildMyDayContent(ctx: CompanyContext, input: { vendedorNome: string; link: string }, now: Date = new Date()): Promise<MorningSummaryContent> {
    const today = brasiliaDay(now)
    const agenda = ctx.can("agenda.own")
    const [appointments, tasks, clients] = await Promise.all([
        agenda ? listAppointments(ctx, { visao: "minha", de: today, ate: today, limit: 100 }, now) : null,
        agenda ? listTasks(ctx, { visao: "minha", situacao: "ate_hoje", offset: 0, limit: SUMMARY_TEXT_ITEMS }, now) : null,
        ctx.can("clients.portfolio") ? listWhoToServe(ctx, now, SUMMARY_TEXT_ITEMS) : null,
    ])
    return {
        vendedorNome: input.vendedorNome,
        dataTexto: summaryDayText(today),
        link: input.link,
        compromissos: (appointments?.items ?? []).map((item) => ({ inicio: item.inicio, tipoNome: item.tipoNome, clientNome: item.clientNome })),
        tarefas: (tasks?.items ?? []).map((task) => ({ titulo: task.titulo, clientNome: task.clientNome, atrasada: task.status === "atrasada" })),
        tarefasTotal: tasks?.total ?? 0,
        clientes: (clients?.itens ?? []).map((client) => ({ nome: client.nomeFantasia || client.razaoSocial, motivos: client.motivos })),
        clientesTotal: clients?.total ?? 0,
    }
}
