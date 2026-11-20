import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { publishConversationOwnership, recordConversationEvent } from "./conversation-events"
import { sendToBolsao } from "./conversation-assignment"
import { reassignOpenLeads, SYSTEM_ACTOR } from "./portfolio-effects"

/**
 * Reserva da conversa da campanha (issue #245). A conversa atribuída pelo envio da campanha ao responsável
 * do destinatário (vendedor do cliente ou rodízio) fica reservada para ele:
 * - o prazo (`horas` da campanha) começa na primeira resposta do cliente (`startCampaignReservation`);
 * - a própria vendedora enviar uma mensagem cumpre a reserva (`fulfillCampaignReservation`) — resposta do
 *   Agente Vendedor, do sistema, de um gestor ou só ler a conversa não cumprem;
 * - vencido sem resposta dela, a rotina `conversa-reserva-vencida` manda a conversa ao Bolsão e deixa o
 *   lead em andamento sem responsável; o dono do cliente (carteira) não muda.
 */

const HOUR_MS = 3_600_000
const BATCH = 200
const TIME_BUDGET_MS = 40_000

/** Reserva a conversa recém-atribuída pelo envio (só se ainda está com essa pessoa e sem reserva). */
export async function reserveForCampaign(conversationId: Types.ObjectId, input: { userId: string; campanhaId: Types.ObjectId; horas: number }): Promise<boolean> {
    const userId = new Types.ObjectId(input.userId)
    const result = await Conversation.updateOne(
        { _id: conversationId, responsavelId: userId, reservaCampanha: null },
        { $set: { reservaCampanha: { userId, campanhaId: input.campanhaId, horas: input.horas, ate: null } } },
    )
    return result.modifiedCount > 0
}

/** Primeira resposta do cliente: o prazo começa a contar (as respostas seguintes não reiniciam). */
export async function startCampaignReservation(conversation: Pick<IConversation, "_id" | "companyId" | "reservaCampanha">, receivedAt: Date): Promise<boolean> {
    const reserva = conversation.reservaCampanha
    if (!reserva || reserva.ate) return false
    const result = await Conversation.updateOne(
        { _id: conversation._id, companyId: conversation.companyId, "reservaCampanha.userId": reserva.userId, "reservaCampanha.ate": null },
        { $set: { "reservaCampanha.ate": new Date(receivedAt.getTime() + reserva.horas * HOUR_MS) } },
    )
    return result.modifiedCount > 0
}

/** A vendedora reservada enviou uma mensagem: a conversa fica com ela, sem prazo novo. */
export async function fulfillCampaignReservation(companyId: string, conversationId: Types.ObjectId | string, senderId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(senderId)) return false
    const result = await Conversation.updateOne(
        { _id: conversationId, companyId, "reservaCampanha.userId": new Types.ObjectId(senderId) },
        { $set: { reservaCampanha: null } },
    )
    return result.modifiedCount > 0
}

/**
 * Reserva vencida: com a conversa ainda com a vendedora reservada, ela fica sem responsável (pendências
 * voltam à fila), vai ao Bolsão (`reserva_vencida`) e o lead em andamento dela fica sem responsável.
 * Conversa já com outra pessoa: só a reserva é limpa. Gravação condicional — se ela respondeu no meio do
 * caminho, nada muda. Devolve se a conversa foi ao Bolsão.
 */
export async function expireCampaignReservation(conversation: IConversation, now: Date): Promise<boolean> {
    const reserva = conversation.reservaCampanha
    if (!reserva?.ate || reserva.ate > now) return false
    const companyId = String(conversation.companyId)
    const holder = String(reserva.userId)
    if (!conversation.responsavelId || String(conversation.responsavelId) !== holder) {
        await Conversation.updateOne({ _id: conversation._id, companyId, "reservaCampanha.userId": reserva.userId, "reservaCampanha.ate": reserva.ate }, { $set: { reservaCampanha: null } })
        return false
    }
    const pending = (conversation.naoLidas ?? []).reduce((sum, item) => sum + item.total, 0)
    const released = (await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId, responsavelId: reserva.userId, "reservaCampanha.userId": reserva.userId, "reservaCampanha.ate": reserva.ate },
        { $set: { responsavelId: null, assumidaEm: null, reservaCampanha: null, naoLidas: pending ? [{ userId: null, total: pending }] : [], updatedAt: now } },
        { returnDocument: "after" },
    ).lean()) as IConversation | null
    if (!released) return false
    await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "devolvida", dados: { motivo: "reserva_vencida", responsavelId: holder } })
    await recordAudit({ companyId, userId: SYSTEM_USER, entidade: "Conversa", entidadeId: String(conversation._id), acao: "ATRIBUIR", antes: { responsavelId: holder }, depois: { responsavelId: null, motivo: "reserva_vencida", campanhaId: String(reserva.campanhaId) } })
    await publishConversationOwnership(released, "conversation-released")
    await sendToBolsao(released, "reserva_vencida", "campanha")
    await reassignOpenLeads(companyId, { clientId: released.clientId, contactId: released.contactId }, null, SYSTEM_ACTOR, { onlyFrom: holder })
    return true
}

/** Rotina `conversa-reserva-vencida` (a cada 5 min; mesmo motor no Docker e na Vercel), por empresa. */
export async function runCampaignReservations(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const companies = await Company.find({ ativa: true }).select("_id").lean()
    let released = 0
    for (const company of companies) {
        if (Date.now() >= deadline) break
        const companyId = company._id as Types.ObjectId
        const skipped: Types.ObjectId[] = []
        try {
            while (Date.now() < deadline) {
                const rows = (await Conversation.find({ companyId, "reservaCampanha.ate": { $ne: null, $lte: now }, _id: { $nin: skipped } }).limit(BATCH).lean()) as IConversation[]
                if (!rows.length) break
                for (const row of rows) {
                    if (await expireCampaignReservation(row, now)) released += 1
                    else skipped.push(row._id)
                }
                if (rows.length < BATCH) break
            }
        } catch (error) {
            loggerFor({ companyId: String(companyId) }).error({ err: error }, "[campanhas] Falha ao vencer as reservas de conversa")
        }
    }
    return `Conversas ao Bolsão por reserva vencida: ${released}`
}
