import { Types } from "mongoose"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { DomainError } from "@/lib/auth/company-route"
import type { IConversation } from "@/lib/db/models/Conversation"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NUMBER_INACTIVE } from "@/features/whatsapp/constants"
import { numberTitle } from "@/features/whatsapp/numbers/title"
import type { ConversationNumberDto } from "../types"

/**
 * Número de WhatsApp de cada conversa (ZC-37): as respostas saem sempre por ele. Número desativado ou removido
 * deixa a conversa visível, com o selo, e sem resposta (o servidor recusa o envio).
 */

export const CONVERSATION_NUMBER_INACTIVE_MESSAGE = "O número desta conversa está desativado. Ative-o em Configurações › WhatsApp para responder."
export const CONVERSATION_NUMBER_REMOVED_MESSAGE = "O número desta conversa foi removido."
export const CONVERSATION_WITHOUT_NUMBER_MESSAGE = "Esta conversa não tem número de WhatsApp. Cadastre um número em Configurações › WhatsApp."

type NumberRow = Pick<IWhatsAppNumber, "_id" | "rotulo" | "verifiedName" | "displayPhoneNumber" | "phoneNumberId" | "situacao" | "ativo">

export function toConversationNumberDto(id: string, row: NumberRow | undefined): ConversationNumberDto {
    if (!row) return { id, titulo: "Número removido", nomeVerificado: null, exibicao: null, situacao: null, ativo: false, removido: true }
    return {
        id,
        titulo: numberTitle(row),
        nomeVerificado: row.verifiedName ?? null,
        exibicao: row.displayPhoneNumber ?? null,
        situacao: row.situacao,
        ativo: row.ativo !== false,
        removido: false,
    }
}

/** Selos dos números de várias conversas, numa consulta só. */
export async function conversationNumbers(companyId: string | Types.ObjectId, conversations: ReadonlyArray<Pick<IConversation, "whatsappNumberId">>): Promise<Map<string, ConversationNumberDto>> {
    const ids = [...new Set(conversations.map((conversation) => conversation.whatsappNumberId).filter(Boolean).map(String))]
    const result = new Map<string, ConversationNumberDto>()
    if (!ids.length) return result
    const rows = (await WhatsAppNumber.find({ companyId: new Types.ObjectId(String(companyId)), _id: { $in: ids.map((id) => new Types.ObjectId(id)) } })
        .select({ rotulo: 1, verifiedName: 1, displayPhoneNumber: 1, phoneNumberId: 1, situacao: 1, ativo: 1 })
        .lean()) as NumberRow[]
    const byId = new Map(rows.map((row) => [String(row._id), row]))
    for (const id of ids) result.set(id, toConversationNumberDto(id, byId.get(id)))
    return result
}

export function numberOfConversation(map: Map<string, ConversationNumberDto>, conversation: Pick<IConversation, "whatsappNumberId">): ConversationNumberDto | null {
    return conversation.whatsappNumberId ? (map.get(String(conversation.whatsappNumberId)) ?? null) : null
}

/** A conversa pode enviar? Lança o 409 de cada motivo (sem número, removido, desativado). */
export async function assertConversationNumberUsable(conversation: Pick<IConversation, "companyId" | "whatsappNumberId">): Promise<void> {
    if (!conversation.whatsappNumberId) throw new DomainError(409, CONVERSATION_WITHOUT_NUMBER_MESSAGE, WHATSAPP_NOT_CONFIGURED)
    const row = await WhatsAppNumber.findOne({ _id: conversation.whatsappNumberId, companyId: conversation.companyId }).select({ ativo: 1 }).lean()
    if (!row) throw new DomainError(409, CONVERSATION_NUMBER_REMOVED_MESSAGE, WHATSAPP_NOT_CONFIGURED)
    if (row.ativo === false) throw new DomainError(409, CONVERSATION_NUMBER_INACTIVE_MESSAGE, WHATSAPP_NUMBER_INACTIVE)
}
