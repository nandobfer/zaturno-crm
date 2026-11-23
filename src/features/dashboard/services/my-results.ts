import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Conversation } from "@/lib/db/models/Conversation"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { Message } from "@/lib/db/models/Message"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { businessMinutesBetween } from "@/features/conversations/utils/business-time"
import type { DashboardQuery } from "../schemas"
import type { MyResultsDto } from "../types"
import { resolvePeriod } from "../utils/period"
import { indicator } from "../utils/trend"
import { dashboardLeadFilter, inRange, leadIdsWhere, quoteTotal } from "./dashboard-scope"
import { convertedValueTotal } from "./converted-value"
import { SALE_STAGE } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"

/**
 * "Meus resultados" — só os MEUS números, sem comparação com outros vendedores:
 * convertido no período, taxa de conversão sobre valor, carteira em cotação, potencial na coluna da
 * primeira cotação (de fábrica, Venda quente; com a automação desligada, todas as colunas em andamento),
 * leads sem proposta (em andamento, fora da coluna de entrada), respostas recebidas e tempo médio de
 * resposta (minutos comerciais).
 */

async function convertedValue(companyId: string, leadIds: Types.ObjectId[], inicio: Date | null, fim: Date) {
    if (!leadIds.length) return 0
    const events = await LeadEvent.find({ companyId, leadId: { $in: leadIds }, tipo: "etapa", para: SALE_STAGE, ...inRange("em", inicio, fim) }).select("leadId").lean()
    // Soma das cotações aceitas.
    return convertedValueTotal(companyId, [...new Set(events.map((e) => String(e.leadId)))].map((id) => new Types.ObjectId(id)))
}

async function conversionRate(companyId: string, leadIds: Types.ObjectId[], inicio: Date | null, fim: Date) {
    if (!leadIds.length) return 0
    const quotes = await Quote.find({ companyId, leadId: { $in: leadIds }, ...inRange("createdAt", inicio, fim) }).select("total status").lean()
    const total = quotes.reduce((sum, q) => sum + (q.total ?? 0), 0)
    const accepted = quotes.filter((q) => q.status === "aceita").reduce((sum, q) => sum + (q.total ?? 0), 0)
    return total > 0 ? Math.round((accepted / total) * 1000) / 10 : 0
}

async function replies(companyId: string, conversationIds: Types.ObjectId[], inicio: Date | null, fim: Date) {
    if (!conversationIds.length) return 0
    return Message.countDocuments({ companyId, conversationId: { $in: conversationIds }, direcao: "entrada", ...inRange("enviadaEm", inicio, fim) })
}

/** Média de minutos comerciais entre a mensagem do cliente e a nossa resposta seguinte. */
async function averageResponse(companyId: string, conversationIds: Types.ObjectId[], inicio: Date | null, fim: Date): Promise<number | null> {
    if (!conversationIds.length) return null
    const messages = await Message.find({ companyId, conversationId: { $in: conversationIds }, ...inRange("enviadaEm", inicio, fim) })
        .sort({ conversationId: 1, enviadaEm: 1 })
        .select("conversationId direcao enviadaEm autor")
        .limit(5000)
        .lean()
    const samples: number[] = []
    let pending: { conversation: string; at: Date } | null = null
    for (const message of messages) {
        const conversation = String(message.conversationId)
        if (pending && pending.conversation !== conversation) pending = null
        if (message.direcao === "entrada") pending ??= { conversation, at: new Date(message.enviadaEm) }
        else if (pending && message.autor === "usuario") {
            samples.push(businessMinutesBetween(pending.at, new Date(message.enviadaEm)))
            pending = null
        }
    }
    return samples.length ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) : null
}

export async function myResults(ctx: CompanyContext, query: DashboardQuery, now = new Date()): Promise<MyResultsDto> {
    await dbConnect()
    const period = resolvePeriod(query, now)
    const me = new Types.ObjectId(ctx.auth.subjectId)
    const mine = { $and: [await dashboardLeadFilter(ctx, query), { responsavelId: me }] }
    const leadIds = await leadIdsWhere(mine)
    const conversationIds = (await Conversation.find({ companyId: ctx.companyId, responsavelId: me }).select("_id").lean()).map((c) => c._id)
    const prev = period.anterior

    const [convertido, convertidoAnterior, taxa, taxaAnterior, respostas, respostasAnterior, tempo, tempoAnterior] = await Promise.all([
        convertedValue(ctx.companyId, leadIds, period.inicio, period.fim),
        prev ? convertedValue(ctx.companyId, leadIds, prev.inicio, prev.fim) : null,
        conversionRate(ctx.companyId, leadIds, period.inicio, period.fim),
        prev ? conversionRate(ctx.companyId, leadIds, prev.inicio, prev.fim) : null,
        replies(ctx.companyId, conversationIds, period.inicio, period.fim),
        prev ? replies(ctx.companyId, conversationIds, prev.inicio, prev.fim) : null,
        averageResponse(ctx.companyId, conversationIds, period.inicio, period.fim),
        prev ? averageResponse(ctx.companyId, conversationIds, prev.inicio, prev.fim) : null,
    ])
    const { automacoes } = await getFunnelBoard(ctx.companyId)
    const hotIds = await leadIdsWhere({ $and: [mine, automacoes.primeiraCotacao ? { etapa: automacoes.primeiraCotacao } : { emAndamento: true }] })
    const activeIds = await leadIdsWhere({ $and: [mine, { emAndamento: true, etapa: { $ne: automacoes.entrada } }] })
    const withQuote = new Set((await Quote.find({ companyId: ctx.companyId, leadId: { $in: activeIds } }).select("leadId").lean()).map((q) => String(q.leadId)))

    return {
        convertido: indicator(convertido, convertidoAnterior),
        taxaConversao: indicator(taxa, taxaAnterior),
        carteiraEmCotacao: await quoteTotal(ctx.companyId, leadIds, ["aberta"]),
        potencialVendaQuente: await quoteTotal(ctx.companyId, hotIds, ["aberta"]),
        leadsSemProposta: activeIds.filter((id) => !withQuote.has(String(id))).length,
        respostas: indicator(respostas, respostasAnterior),
        tempoMedioRespostaMin: tempo === null ? null : indicator(tempo, tempoAnterior),
    }
}

