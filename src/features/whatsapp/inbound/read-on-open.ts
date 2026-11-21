import { Types } from "mongoose"
import { Message } from "@/lib/db/models/Message"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { credentialsOf } from "../numbers/credentials"
import { markMessageRead } from "../meta/read-receipt"

/** A Meta só aceita confirmar leitura de mensagens recebidas nos últimos 30 dias. */
const READ_RECEIPT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/**
 * Confirmação de leitura "Ao abrir a conversa" (Configurações › WhatsApp): quem abre a conversa no
 * atendimento marca como lida a última mensagem recebida do cliente (a Meta marca as anteriores).
 * Outras escolhas da empresa não enviam nada. Nunca lança.
 */
export async function sendReadReceiptOnOpen(companyId: string, conversationId: Types.ObjectId): Promise<boolean> {
    const number = (await WhatsAppNumber.findOne({ companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppNumber | null
    if (!number || number.confirmacaoLeitura !== "ao_abrir") return false
    const last = await Message.findOne({ companyId: number.companyId, conversationId, direcao: "entrada", canalMessageId: { $type: "string" }, enviadaEm: { $gte: new Date(Date.now() - READ_RECEIPT_MAX_AGE_MS) } })
        .sort({ enviadaEm: -1 })
        .select({ canalMessageId: 1 })
        .lean()
    const credentials = credentialsOf(number)
    if (!last?.canalMessageId || !credentials) return false
    return markMessageRead(credentials, last.canalMessageId, false).catch(() => false)
}
