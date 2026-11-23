import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { dbConnect } from "@/lib/db"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { classifyConversation, mostUrgent, NEXT_ACTIONS_PRIORITY, QUEUE_PRIORITY, type QueueFlag } from "@/features/conversations/utils/queues"
import { effectiveInterest } from "@/features/funnel/utils/interest"
import { leadDisplayNames } from "@/features/funnel/services/lead-query"
import type { DashboardQuery } from "../schemas"
import type { MyDayDto } from "../types"
import { dashboardConversationFilter, dashboardLeadFilter } from "./dashboard-scope"

/**
 * "Meu dia": filas de ação das MINHAS conversas com destaque das críticas; "Próximas
 * ações" (até 8, cada conversa uma vez pelo motivo mais urgente); leads quentes (4–5, até 5) e
 * recém-atribuídos a mim (até 5).
 */

const CRITICAL: readonly QueueFlag[] = ["sla_estourado", "janela_expirando", "sem_responsavel_aguardando"]

export async function myDay(ctx: CompanyContext, query: DashboardQuery, now = new Date()): Promise<MyDayDto> {
    await dbConnect()
    const me = new Types.ObjectId(ctx.auth.subjectId)
    const conversations = (await Conversation.find({ $and: [await dashboardConversationFilter(ctx, query), { responsavelId: me }] }).limit(2000).lean()) as IConversation[]
    const clientIds = conversations.map((c) => c.clientId).filter((id): id is Types.ObjectId => Boolean(id))
    const openQuoteClients = new Set((await Quote.find({ companyId: ctx.companyId, clientId: { $in: clientIds }, status: "aberta" }).select("clientId").lean()).map((q) => String(q.clientId)))

    const filas = Object.fromEntries(QUEUE_PRIORITY.map((flag) => [flag, 0])) as Record<QueueFlag, number>
    const ranked: Array<{ conversation: IConversation; motivo: QueueFlag }> = []
    for (const conversation of conversations) {
        const flags = classifyConversation({ ...conversation, responsavelId: String(conversation.responsavelId), hasOpenQuote: conversation.clientId ? openQuoteClients.has(String(conversation.clientId)) : false }, now)
        for (const flag of flags) filas[flag] += 1
        const motivo = mostUrgent(flags, NEXT_ACTIONS_PRIORITY)
        if (motivo) ranked.push({ conversation, motivo })
    }
    ranked.sort((a, b) => NEXT_ACTIONS_PRIORITY.indexOf(a.motivo) - NEXT_ACTIONS_PRIORITY.indexOf(b.motivo) || (a.conversation.ultimaMensagemEm?.getTime() ?? 0) - (b.conversation.ultimaMensagemEm?.getTime() ?? 0))
    const top = ranked.slice(0, 8)
    const contacts = new Map((await Contact.find({ companyId: ctx.companyId, _id: { $in: top.map((r) => r.conversation.contactId) } }).select("_id nome").lean()).map((c) => [String(c._id), c.nome]))

    const leadBase = { $and: [await dashboardLeadFilter(ctx, query), { responsavelId: me, ...OPEN_LEAD_FILTER }] }
    const myLeads = (await Lead.find(leadBase).limit(1000).lean()) as ILead[]
    const openLeadQuotes = new Set((await Quote.find({ companyId: ctx.companyId, leadId: { $in: myLeads.map((l) => l._id) }, status: "aberta" }).select("leadId").lean()).map((q) => String(q.leadId)))
    const hot = myLeads
        .map((lead) => ({ lead, interesse: effectiveInterest({ stored: lead.interesse, etapa: lead.etapa, respondeuEm: lead.respondeuEm, hasOpenQuote: openLeadQuotes.has(String(lead._id)), ultimaMovimentacaoEm: lead.ultimaMovimentacaoEm, now }) }))
        .filter((item) => item.interesse >= 4)
        .sort((a, b) => b.interesse - a.interesse)
        .slice(0, 5)
    const assignedEvents = await LeadEvent.find({ companyId: ctx.companyId, tipo: "responsavel", para: ctx.auth.subjectId }).sort({ em: -1 }).limit(20).lean()
    const recentIds = [...new Set(assignedEvents.map((e) => String(e.leadId)))].slice(0, 5)
    const recentLeads = (await Lead.find({ companyId: ctx.companyId, _id: { $in: recentIds.map((id) => new Types.ObjectId(id)) }, responsavelId: me }).lean()) as ILead[]
    const leadNames = await leadDisplayNames(ctx.companyId, [...hot.map((h) => h.lead), ...recentLeads])

    return {
        filas,
        criticas: CRITICAL.filter((flag) => filas[flag] > 0),
        proximasAcoes: top.map(({ conversation, motivo }) => ({
            conversationId: String(conversation._id),
            nome: contacts.get(String(conversation.contactId)) ?? "Contato",
            motivo,
            ultimaMensagemEm: conversation.ultimaMensagemEm ? new Date(conversation.ultimaMensagemEm).toISOString() : null,
        })),
        leadsQuentes: hot.map(({ lead, interesse }) => ({ leadId: String(lead._id), clientId: lead.clientId ? String(lead.clientId) : null, razaoSocial: leadNames.get(String(lead._id)) ?? "Cliente", interesse })),
        recemAtribuidos: recentIds
            .map((id) => recentLeads.find((lead) => String(lead._id) === id))
            .filter((lead): lead is ILead => Boolean(lead))
            .map((lead) => ({
                leadId: String(lead._id),
                clientId: lead.clientId ? String(lead.clientId) : null,
                razaoSocial: leadNames.get(String(lead._id)) ?? "Cliente",
                em: new Date(assignedEvents.find((e) => String(e.leadId) === String(lead._id))!.em).toISOString(),
            })),
    }
}
