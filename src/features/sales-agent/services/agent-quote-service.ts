import { Types } from "mongoose"
import { AgentSession, type IAgentSession } from "@/lib/db/models/AgentSession"
import { Contact } from "@/lib/db/models/Contact"
import type { IConversation } from "@/lib/db/models/Conversation"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { loggerFor } from "@/lib/logger"
import { publishToChannels, userChannel } from "@/lib/pusher/channels"
import { recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { createQuote } from "@/features/funnel/services/quote-service"
import { sendQuoteFromAgent } from "@/features/funnel/services/quote-send-service"
import { AGENT_QUOTE_EVENT, SALES_AGENT_NAME } from "../constants"
import type { QuoteRequest } from "../engine/types"
import { inAgentStage, quoteItemsKey } from "../utils/rules"
import { agentStages } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { sendAgentDocument } from "./agent-messages"
import { openLeadFor } from "./context-service"
import { portfolioSeller } from "./portfolio-seller"
import { agentCompanyContext } from "./system-context"

/**
 * Cotação enviada pelo Agente Vendedor depois da resposta do turno ("Pedido de cotação" desligado):
 * cria a cotação pelas regras de sempre (`origem: "agente"`, preço congelado, lead na coluna da primeira cotação)
 * — ou reaproveita a cotação aberta do agente com os mesmos itens — e envia o PDF pela conversa,
 * com autoria do agente e o vendedor da carteira no rodapé. Registra a pílula na conversa e avisa o
 * vendedor da carteira. Nunca lança: a falha volta para quem chama decidir a resposta ao cliente.
 */

export interface AgentQuoteInput {
    session: Pick<IAgentSession, "_id">
    conversation: IConversation
    request: QuoteRequest
    agentName: string
    prazoDias: number | null
}

export type AgentQuoteResult = { ok: true; quoteId: string; codigo: string | null } | { ok: false; error: string }

/** Cotação aberta do agente neste lead com os mesmos produtos e quantidades. */
async function reusableQuote(companyId: string, leadId: Types.ObjectId, key: string): Promise<IQuote | null> {
    const open = (await Quote.find({ companyId, leadId, status: "aberta", origem: "agente" }).sort({ createdAt: -1 }).limit(10).lean()) as IQuote[]
    return open.find((quote) => quoteItemsKey(quote.itens.filter((item) => item.productId).map((item) => ({ productId: String(item.productId), quantidade: item.quantidade }))) === key) ?? null
}

export async function sendAgentQuote(input: AgentQuoteInput): Promise<AgentQuoteResult> {
    const { conversation, request } = input
    const companyId = String(conversation.companyId)
    const log = loggerFor({ companyId })
    try {
        const ctx = await agentCompanyContext(companyId)
        if (!ctx) return { ok: false, error: "Empresa inativa" }
        if (!conversation.clientId) return { ok: false, error: "Contato sem cliente vinculado" }
        const lead = await openLeadFor(companyId, conversation)
        if (!lead || !inAgentStage(lead.etapa, agentStages(await getFunnelBoard(companyId)))) return { ok: false, error: "Lead fora das colunas em que o agente atua" }
        const itens = request.itens.map((item) => ({ productId: item.productId, quantidade: item.quantidade }))
        const existing = await reusableQuote(companyId, lead._id as Types.ObjectId, quoteItemsKey(itens))
        const quote = existing ? { id: String(existing._id), codigo: existing.codigo ?? null } : await createQuote(ctx, String(lead._id), { itens }, { origem: "agente" }).then((dto) => ({ id: dto.id, codigo: dto.codigo ?? null }))
        const seller = await portfolioSeller(conversation)
        await sendQuoteFromAgent(ctx, String(lead._id), quote.id, {
            conversation,
            prazoDias: input.prazoDias,
            vendedor: seller ? { nome: seller.nome, telefone: seller.telefone, email: seller.email } : null,
            autorNome: `${SALES_AGENT_NAME} (${input.agentName})`,
            deliver: (file) => sendAgentDocument(conversation, { ...file, legenda: quote.codigo ? `Cotação ${quote.codigo}` : "Cotação", agenteNome: input.agentName, sessionId: input.session._id }),
        })
        await AgentSession.updateOne({ _id: input.session._id }, { $set: { quoteId: new Types.ObjectId(quote.id) } })
        await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "agente_cotacao", dados: { sessionId: String(input.session._id), quoteId: quote.id, codigo: quote.codigo, total: request.total, agenteNome: input.agentName } })
        if (seller) {
            const contact = await Contact.findOne({ _id: conversation.contactId, companyId }).select("nome").lean()
            await publishToChannels([userChannel(seller.id)], AGENT_QUOTE_EVENT, { companyId, conversationId: String(conversation._id), contatoNome: contact?.nome ?? "o contato", codigo: quote.codigo }, companyId)
        }
        log.info({ conversationId: String(conversation._id), quoteId: quote.id, reaproveitada: Boolean(existing) }, "[sales-agent] Cotação enviada pelo agente")
        return { ok: true, quoteId: quote.id, codigo: quote.codigo }
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        log.warn({ err: message, conversationId: String(conversation._id) }, "[sales-agent] Não foi possível enviar a cotação do agente")
        return { ok: false, error: message }
    }
}
