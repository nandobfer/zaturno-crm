import { Types } from "mongoose"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Message } from "@/lib/db/models/Message"
import { publishCompanyEvent } from "@/lib/pusher/channels"

/**
 * Resposta do cliente a uma campanha (regra do orquestrador antigo, `attributeReply`): a mensagem
 * citada que é de um destinatário; senão, o último envio de campanha ao contato nas 72 h ANTES da resposta (`at`, o
 * horário em que ela chegou: na retomada do encaminhamento, um envio posterior a ela não conta — ZC-90).
 * A Meta informa o horário da resposta em segundos inteiros e o envio é gravado em milissegundos: a comparação é por
 * segundo, e envio no MESMO segundo da resposta conta como anterior a ela (`replyWindowEnd`) — mas nunca um envio
 * posterior ao instante em que o CRM recebeu a resposta (`receivedAt`, precisão do servidor), que não pode ser respondido
 * por ela. O horário do envio comparado é o início da tentativa aceita (`envioIniciadoEm`, antes da chamada ao canal):
 * `enviadoEm` só é gravado depois do retorno da Meta e das gravações do envio, e pode ser posterior à resposta.
 * Destinatário anterior ao campo usa `enviadoEm`.
 * Marca `respondeuEm` (uma vez) e liga a mensagem à campanha (`campanhaId`).
 */
export const REPLY_ATTRIBUTION_HOURS = 72

/** Fim (exclusivo) da janela de envios que a resposta pode responder: o fim do segundo em que ela chegou. */
export const replyWindowEnd = (at: Date): Date => new Date(Math.floor(at.getTime() / 1000) * 1000 + 1000)

/** Último instante (inclusivo) de envio que a resposta pode responder: o fim do segundo dela, limitado ao recebimento. */
export const replyWindowLast = (at: Date, receivedAt: Date | null): Date => {
    const endOfSecond = replyWindowEnd(at).getTime() - 1
    return new Date(receivedAt ? Math.min(endOfSecond, receivedAt.getTime()) : endOfSecond)
}

export async function recordCampaignReply(input: { companyId: string; contactId: Types.ObjectId; quotedMessageId: string | null; messageId: Types.ObjectId; at: Date; receivedAt?: Date | null }): Promise<boolean> {
    const companyId = new Types.ObjectId(input.companyId)
    let recipient = input.quotedMessageId ? await CampaignRecipient.findOne({ companyId, providerMessageId: input.quotedMessageId }).lean() : null
    if (!recipient) {
        const since = new Date(input.at.getTime() - REPLY_ATTRIBUTION_HOURS * 3_600_000)
        const window = { $gte: since, $lte: replyWindowLast(input.at, input.receivedAt ?? null) }
        recipient = await CampaignRecipient.findOne({
            companyId,
            contactId: input.contactId,
            status: { $in: ["enviado", "entregue", "lida"] },
            $or: [{ envioIniciadoEm: window }, { envioIniciadoEm: null, enviadoEm: window }],
        })
            .sort({ envioIniciadoEm: -1, enviadoEm: -1 })
            .lean()
    }
    if (!recipient) return false
    await Message.updateOne({ _id: input.messageId, companyId }, { $set: { campanhaId: recipient.campaignId } })
    const result = await CampaignRecipient.updateOne({ _id: recipient._id, companyId, respondeuEm: null }, { $set: { respondeuEm: input.at } })
    if (result.modifiedCount) await publishCompanyEvent({ companyId: input.companyId, filialId: null, event: "campaign-updated", payload: { campaignId: String(recipient.campaignId) } })
    return result.modifiedCount > 0
}
