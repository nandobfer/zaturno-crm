import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Lead } from "@/lib/db/models/Lead"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { classifyConversation, type QueueFlag } from "@/features/conversations/utils/queues"
import { listCompanyMembers } from "@/features/users/services/company-members"
import { leadDisplayNames } from "@/features/funnel/services/lead-query"
import type { DashboardQuery } from "../schemas"
import type { TeamCardKey, TeamDto } from "../types"
import { dashboardConversationFilter, dashboardLeadFilter } from "./dashboard-scope"

/**
 * "Time": cartões interativos (aguardando, SLA estourado, sem responsável, abandonadas,
 * paradas) com os itens, tabela por vendedor em ORDEM ALFABÉTICA (sem ranking) e leads sem
 * responsável para atribuir sem sair da tela.
 */

const CARD_FLAG: Record<TeamCardKey, QueueFlag> = {
    aguardando: "aguardando_resposta",
    sla_estourado: "sla_estourado",
    sem_responsavel: "sem_responsavel_aguardando",
    abandonadas: "abandonada",
    paradas: "parada",
}
const MAX_ITEMS = 50

export async function team(ctx: CompanyContext, query: DashboardQuery, now = new Date()): Promise<TeamDto> {
    await dbConnect()
    const conversations = (await Conversation.find(await dashboardConversationFilter(ctx, query)).limit(5000).lean()) as IConversation[]
    const clientIds = conversations.map((c) => c.clientId).filter((id): id is Types.ObjectId => Boolean(id))
    const openQuoteClients = new Set((await Quote.find({ companyId: ctx.companyId, clientId: { $in: clientIds }, status: "aberta" }).select("clientId").lean()).map((q) => String(q.clientId)))
    const members = await listCompanyMembers(ctx.companyId)
    const names = new Map(members.map((member) => [member.id, member.nome]))
    const contactNames = new Map((await Contact.find({ companyId: ctx.companyId, _id: { $in: conversations.map((c) => c.contactId) } }).select("_id nome").lean()).map((c) => [String(c._id), c.nome]))

    const cards = Object.fromEntries((Object.keys(CARD_FLAG) as TeamCardKey[]).map((key) => [key, { total: 0, itens: [] as TeamDto["cards"][TeamCardKey]["itens"] }])) as TeamDto["cards"]
    const perSeller = new Map<string, { conversas: number; aguardando: number; slaEstourado: number }>()
    for (const conversation of conversations) {
        const owner = conversation.responsavelId ? String(conversation.responsavelId) : null
        const flags = classifyConversation({ ...conversation, responsavelId: owner, hasOpenQuote: conversation.clientId ? openQuoteClients.has(String(conversation.clientId)) : false }, now)
        for (const key of Object.keys(CARD_FLAG) as TeamCardKey[]) {
            if (!flags.includes(CARD_FLAG[key])) continue
            cards[key].total += 1
            if (cards[key].itens.length < MAX_ITEMS) {
                cards[key].itens.push({ conversationId: String(conversation._id), nome: contactNames.get(String(conversation.contactId)) ?? "Contato", responsavelNome: owner ? (names.get(owner) ?? null) : null })
            }
        }
        if (owner) {
            const row = perSeller.get(owner) ?? { conversas: 0, aguardando: 0, slaEstourado: 0 }
            row.conversas += 1
            if (flags.includes("aguardando_resposta")) row.aguardando += 1
            if (flags.includes("sla_estourado")) row.slaEstourado += 1
            perSeller.set(owner, row)
        }
    }

    const leadFilter = await dashboardLeadFilter(ctx, query)
    const activeLeads = await Lead.find({ $and: [leadFilter, OPEN_LEAD_FILTER] }).select("_id clientId contactId responsavelId etapa").limit(5000).lean()
    const quotesOpen = await Quote.find({ companyId: ctx.companyId, leadId: { $in: activeLeads.map((l) => l._id) }, status: "aberta" }).select("leadId total").lean()
    const quoteByLead = new Map(quotesOpen.map((q) => [String(q.leadId), q.total ?? 0]))
    const leadStats = new Map<string, { leadsAtivos: number; emCotacao: number }>()
    for (const lead of activeLeads) {
        if (!lead.responsavelId) continue
        const key = String(lead.responsavelId)
        const row = leadStats.get(key) ?? { leadsAtivos: 0, emCotacao: 0 }
        row.leadsAtivos += 1
        row.emCotacao += quoteByLead.get(String(lead._id)) ?? 0
        leadStats.set(key, row)
    }
    const unassigned = activeLeads.filter((lead) => !lead.responsavelId).slice(0, MAX_ITEMS)
    const leadNames = await leadDisplayNames(ctx.companyId, unassigned)
    const branchNames = new Map((await Branch.find({ companyId: ctx.companyId }).select("_id nome").lean()).map((b) => [String(b._id), b.nome]))

    const allowedBranches = query.filial?.length ? new Set(query.filial) : null
    const vendedores = members
        .filter((member) => !allowedBranches || member.filiais.some((id) => allowedBranches.has(id)))
        .map((member) => ({
            id: member.id,
            nome: member.nome,
            filiais: member.filiais.map((id) => branchNames.get(id)).filter((name): name is string => Boolean(name)),
            conversas: perSeller.get(member.id)?.conversas ?? 0,
            aguardando: perSeller.get(member.id)?.aguardando ?? 0,
            slaEstourado: perSeller.get(member.id)?.slaEstourado ?? 0,
            leadsAtivos: leadStats.get(member.id)?.leadsAtivos ?? 0,
            emCotacao: leadStats.get(member.id)?.emCotacao ?? 0,
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))

    return {
        cards,
        vendedores,
        leadsSemResponsavel: unassigned.map((lead) => ({ leadId: String(lead._id), razaoSocial: leadNames.get(String(lead._id)) ?? "Cliente", etapa: lead.etapa })),
    }
}
