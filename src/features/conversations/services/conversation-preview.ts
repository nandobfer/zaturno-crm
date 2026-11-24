import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import type { CompanyContext } from "@/lib/auth/context"
import type { ConversationPreviewDto } from "@/features/clients/types"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { conversationScopeFilter } from "./conversation-access"

/**
 * Conversa da ficha do cliente: só identifica a conversa mais recente e a janela de 24 h.
 * As mensagens são carregadas pelo cliente com a MESMA linha do tempo do Atendimento
 * (`GET /conversations/{id}/timeline`), que repete permissão e escopo.
 */
export async function getConversationPreview(ctx: CompanyContext, clientId: string): Promise<ConversationPreviewDto | null> {
    if (!ctx.can("conversations.view") || !Types.ObjectId.isValid(clientId)) return null
    await dbConnect()
    const conversation = (await Conversation.findOne({ ...(await conversationScopeFilter(ctx)), clientId: new Types.ObjectId(clientId) })
        .sort({ ultimaMensagemEm: -1 })
        .lean()) as IConversation | null
    if (!conversation) return null
    const names = await userDisplayNames([conversation.responsavelId])
    return {
        conversationId: String(conversation._id),
        janelaExpiraEm: conversation.janelaExpiraEm ? new Date(conversation.janelaExpiraEm).toISOString() : null,
        responsavelNome: conversation.responsavelId ? (names.get(String(conversation.responsavelId)) ?? null) : null,
    }
}

/**
 * Conversa de cada contato, só as que a pessoa vê: sem `conversations.view`, nenhuma; com escopo de
 * filial/carteira, a conversa fora dele fica de fora (não revela conversa de outra carteira). Com conversas
 * em mais de um número de WhatsApp (ZC-37), vale a de mensagem mais recente.
 */
export async function contactConversationIds(ctx: CompanyContext, contactIds: Types.ObjectId[]): Promise<Map<string, string>> {
    if (!ctx.can("conversations.view") || contactIds.length === 0) return new Map()
    await dbConnect()
    const rows = (await Conversation.find({ ...(await conversationScopeFilter(ctx)), contactId: { $in: contactIds } })
        .sort({ ultimaMensagemEm: 1 })
        .select("_id contactId")
        .lean()) as Pick<IConversation, "_id" | "contactId">[]
    // Ordem crescente: a mais recente de cada contato fica por último no Map.
    return new Map(rows.map((row) => [String(row.contactId), String(row._id)]))
}
