import { Campaign } from "@/lib/db/models/Campaign"
import { Message } from "@/lib/db/models/Message"
import type { CompanyContext } from "@/lib/auth/context"
import { brasiliaDay } from "@/features/offers/constants"
import type { ConversationCampaignDto } from "../types"
import { findScopedConversation } from "./conversation-access"

/**
 * Campanha de onde a conversa veio (a mensagem de campanha mais recente), com as regras para o vendedor
 * consultar sem sair do atendimento. Só aparece enquanto a campanha vale: não abortada e dentro do período
 * (sem período, campanha antiga, enquanto não encerrada). Fora do escopo da conversa = 404.
 */
export async function conversationCampaign(ctx: CompanyContext, conversationId: string): Promise<ConversationCampaignDto | null> {
    const conversation = await findScopedConversation(ctx, conversationId)
    const message = await Message.findOne({ companyId: ctx.companyId, conversationId: conversation._id, campanhaId: { $ne: null } })
        .sort({ enviadaEm: -1 })
        .select("campanhaId")
        .lean()
    if (!message?.campanhaId) return null
    const campaign = await Campaign.findOne({ _id: message.campanhaId, companyId: ctx.companyId }).select("_id codigo nome regras periodo status").lean()
    if (!campaign || campaign.status === "abortada") return null
    const today = brasiliaDay(new Date())
    if (campaign.periodo?.fim ? campaign.periodo.fim < today : campaign.status === "concluida") return null
    return {
        id: String(campaign._id),
        codigo: campaign.codigo,
        nome: campaign.nome,
        regras: campaign.regras ?? "",
        periodo: { inicio: campaign.periodo?.inicio ?? null, fim: campaign.periodo?.fim ?? null },
    }
}
