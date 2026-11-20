import { Types } from "mongoose"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { publishConversationOwnership, recordConversationEvent } from "@/features/conversations/services/conversation-events"

/**
 * Devolução do cliente ao Bolsão pela rotina da carteira (issues #88 e #245): as conversas com o ex-dono
 * (ou o provisório dele) ficam sem responsável e a regra da carteira as manda ao Bolsão.
 */
export async function releaseConversations(companyId: Types.ObjectId, clientId: Types.ObjectId, motivo: "sem_contato" | "sem_venda", holders: readonly string[]): Promise<void> {
    const conversations = (await Conversation.find({ companyId, clientId, responsavelId: { $in: holders.map((holder) => new Types.ObjectId(holder)) } }).lean()) as IConversation[]
    for (const conversation of conversations) {
        const pending = (conversation.naoLidas ?? []).reduce((sum, item) => sum + item.total, 0)
        const updated = (await Conversation.findOneAndUpdate(
            { _id: conversation._id, companyId, responsavelId: conversation.responsavelId },
            { $set: { responsavelId: null, assumidaEm: null, naoLidas: pending ? [{ userId: null, total: pending }] : [], updatedAt: new Date() } },
            { returnDocument: "after" },
        ).lean()) as IConversation | null
        if (!updated) continue
        await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "devolvida", dados: { motivo } })
        await recordAudit({ companyId: String(companyId), userId: SYSTEM_USER, entidade: "Conversa", entidadeId: String(conversation._id), acao: "ATRIBUIR", antes: { responsavelId: String(conversation.responsavelId) }, depois: { responsavelId: null, motivo } })
        await publishConversationOwnership(updated, "conversation-released")
        await evaluateConversationOwner(updated, { origem: "carteira" })
    }
}
