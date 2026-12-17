import { Types } from "mongoose"
import { AgentSession, type IAgentSession } from "@/lib/db/models/AgentSession"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishToChannels, userChannel } from "@/lib/pusher/channels"
import { createQuote } from "@/features/funnel/services/quote-service"
import { decideConversationOwner, evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { summarizeLine } from "@/features/ai/server/summary"
import { assignCampaignLeadsToConversationOwner } from "@/features/campaigns/services/campaign-lead-owner"
import { AGENT_HANDOFF_EVENT, QUOTE_REASONS, SALES_AGENT_ACTOR, SALES_AGENT_AUDIT_ENTITY, handoffReasonLabel, type HandoffReason } from "../constants"
import { firstName, handoffMessage, inAgentStage, quoteItemsFrom } from "../utils/rules"
import { agentStages } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { buildHandoffSummary } from "../utils/summary"
import { sendAgentMessages } from "./agent-messages"
import { openLeadFor } from "./context-service"
import { endSession } from "./session-service"
import { agentCompanyContext } from "./system-context"

/**
 * Passagem do Agente Vendedor para o vendedor, nesta ordem: mensagem ao cliente (destino e horário
 * comercial), nota de resumo (só para a equipe), cotação montada (quando cabe), destino pela regra
 * da carteira (vendedor elegível ou Bolsão), aviso pessoal ao vendedor e a pílula da passagem.
 * Falha em uma etapa não impede as demais (a conversa nunca fica presa com o agente).
 */

export interface HandoffInput {
    session: IAgentSession
    conversation: IConversation
    motivo: HandoffReason
    assunto: string | null
    agentName: string
    /** Nomes dos produtos apresentados, para o resumo. */
    considerados: string[]
    frota: Array<{ segmento: string; quantidade: string }>
    now?: Date
}

export async function handoffToSeller(input: HandoffInput): Promise<{ destino: "vendedor" | "bolsao"; quoteId: string | null }> {
    const { session, conversation, motivo } = input
    const companyId = String(conversation.companyId)
    const log = loggerFor({ companyId })
    const now = input.now ?? new Date()
    const motivoTexto = handoffReasonLabel(motivo, input.assunto)

    // 1. Destino (decidido antes, para a mensagem dizer para quem vai).
    const decision = await decideConversationOwner(conversation, { origem: "agente" })
    const sellerId = decision.tipo === "atribuir" ? decision.userId : null
    const sellerName = sellerId ? ((await userDisplayNames([sellerId])).get(sellerId) ?? null) : null
    const destinoNome = sellerName ?? "o Bolsão"

    // 2. Mensagem ao cliente.
    await sendAgentMessages(conversation, { textos: [handoffMessage({ sellerFirstName: sellerName ? firstName(sellerName) : null, now, motivo })], agenteNome: input.agentName, sessionId: session._id })

    // 3. Cotação montada: pedido de cotação/compra/volume, lead com cliente e produto escolhido.
    // A cotação já enviada pelo agente neste atendimento vai no resumo (não monta outra).
    const sentQuote = session.quoteId ? ((await Quote.findOne({ _id: session.quoteId, companyId }).select("codigo").lean()) as Pick<IQuote, "_id" | "codigo"> | null) : null
    let quote: { id: string; codigo: string | null } | null = sentQuote ? { id: String(sentQuote._id), codigo: sentQuote.codigo ?? null } : null
    const [lead, board] = await Promise.all([openLeadFor(companyId, conversation), getFunnelBoard(companyId)])
    const canQuote = !quote && QUOTE_REASONS.has(motivo) && session.escolhidos.length > 0 && conversation.clientId && lead && inAgentStage(lead.etapa, agentStages(board))
    if (canQuote) {
        try {
            const ctx = await agentCompanyContext(companyId)
            if (ctx) {
                const itens = quoteItemsFrom(session.escolhidos.map((item) => ({ productId: String(item.productId), quantidade: item.quantidade })))
                const created = await createQuote(ctx, String(lead._id), { itens: itens.map((item) => ({ productId: item.productId, quantidade: item.quantidade })) }, { origem: "agente" })
                quote = { id: created.id, codigo: created.codigo ?? null }
            }
        } catch (error) {
            log.warn({ err: error instanceof Error ? error.message : error, conversationId: String(conversation._id) }, "[sales-agent] Não foi possível montar a cotação na passagem")
        }
    }

    // 4. Nota de resumo (só para a equipe).
    const summary = buildHandoffSummary({
        motivo: motivoTexto,
        segmento: session.segmento,
        grupo: session.grupo,
        qualificacao: session.qualificacao,
        considerados: input.considerados,
        escolhidos: session.escolhidos.map((item) => ({ nome: item.nome, quantidade: item.quantidade, ofertaExtra: item.ofertaExtra })),
        jogadas: session.jogadas,
        perfilIndisponivel: session.perfilIndisponivel,
        frota: input.frota,
        semCliente: !conversation.clientId,
        indisponivel: motivo === "agente_indisponivel",
        cotacao: quote?.codigo ?? null,
    })
    const necessidade = motivo === "agente_indisponivel" ? summary.necessidade : await summarizeLine(summary.texto, 120, companyId)
    const resumo = { ...summary, necessidade }
    await recordConversationEvent({
        companyId,
        conversationId: conversation._id,
        tipo: "agente_resumo",
        dados: { sessionId: String(session._id), motivo: motivoTexto, necessidade, texto: summary.texto, semCliente: !conversation.clientId, quoteId: quote?.id ?? null, quoteCodigo: quote?.codigo ?? null, produtos: session.escolhidos.map((item) => ({ nome: item.nome, quantidade: item.quantidade })) },
    })

    // 5. Encerra o atendimento ("Passada pelo agente" até alguém assumir) e aplica o destino.
    await AgentSession.updateOne(
        { _id: session._id },
        { $set: { motivo, assunto: input.assunto, resumo, quoteId: quote ? new Types.ObjectId(quote.id) : null, destino: { tipo: sellerId ? "vendedor" : "bolsao", userId: sellerId ? new Types.ObjectId(sellerId) : null, nome: sellerName } } },
    )
    await endSession(session, { status: "passado", encerramento: "passagem", motivoTexto, keepAsHandoff: true })
    await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "agente_passagem", dados: { destino: destinoNome, motivo: motivoTexto, sessionId: String(session._id) } })
    const outcome = await evaluateConversationOwner(conversation._id, { origem: "agente" }).catch((error: unknown) => {
        log.error({ err: error, conversationId: String(conversation._id) }, "[sales-agent] Falha ao aplicar o destino da passagem")
        return "inalterada" as const
    })
    // Lead da campanha "Agente Atendente" (ZC-90): nasceu sem responsável e vai ao vendedor que recebeu a conversa.
    await assignCampaignLeadsToConversationOwner(companyId, conversation._id, session.campanhaId).catch((error: unknown) =>
        log.warn({ err: error, conversationId: String(conversation._id) }, "[sales-agent] Falha ao atribuir o lead da campanha na passagem"),
    )
    await recordAudit({ companyId, userId: SALES_AGENT_ACTOR, entidade: SALES_AGENT_AUDIT_ENTITY, entidadeId: String(session._id), acao: "ATRIBUIR", depois: { conversationId: String(conversation._id), motivo: motivoTexto, destino: sellerId ? "vendedor" : "bolsao", vendedorId: sellerId, cotacao: quote?.codigo ?? null } })

    // 6. Aviso pessoal ao vendedor ("O agente passou {cliente} para você").
    if (sellerId && outcome === "atribuida") {
        const contact = await Contact.findOne({ _id: conversation.contactId, companyId }).select("nome").lean()
        await publishToChannels([userChannel(sellerId)], AGENT_HANDOFF_EVENT, { companyId, conversationId: String(conversation._id), contatoNome: contact?.nome ?? "o contato", motivo: motivoTexto }, companyId)
    }
    const fresh = (await Conversation.findById(conversation._id).select("responsavelId").lean()) as Pick<IConversation, "responsavelId"> | null
    log.info({ conversationId: String(conversation._id), motivo, destino: fresh?.responsavelId ? "vendedor" : "bolsao", cotacao: Boolean(quote) }, "[sales-agent] Conversa passada ao vendedor")
    return { destino: fresh?.responsavelId ? "vendedor" : "bolsao", quoteId: quote?.id ?? null }
}
