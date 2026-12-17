import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage, type InboundRoutingStage } from "@/lib/db/models/Message"
import { loggerFor } from "@/lib/logger"
import { detectOptOut } from "@/features/conversations/utils/opt-out"
import { publishConversationUpdated } from "@/features/conversations/services/conversation-events"
import { evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { handleInboundForAgent } from "@/features/sales-agent/services/turn-service"
import { releaseReturnedConversation } from "@/features/sales-agent/services/session-service"
import { isReturnedAwaitingClient } from "@/features/sales-agent/utils/rules"
import { assignCampaignLeadsOfReply } from "@/features/campaigns/services/campaign-lead-owner"
import { recordCampaignReply } from "@/features/campaigns/dispatch/reply-attribution"
import { priceContextFor } from "../services/opt-out-service"

/**
 * Encaminhamento da mensagem recebida (ZC-90), em etapas gravadas na mensagem (`IMessage.encaminhamento`):
 * `atribuir_campanha` (ligar a resposta à campanha) → `encaminhar` (Agente Atendente ou regra da carteira) → `feito`.
 * Cada etapa só avança quando terminou; o que parou no meio é retomado da etapa gravada — pela reentrega do evento ou pela
 * rotina `atendimento-encaminhamento-pendente`, sem depender do provedor reenviar. Repetir é seguro: cada passo é
 * condicional ao estado gravado.
 */

export type OptOutKind = ReturnType<typeof detectOptOut>

/** Etapas que ainda pedem retomada. */
export const PENDING_ROUTING_STAGES: readonly InboundRoutingStage[] = ["atribuir_campanha", "encaminhar"]

const RELEASE_ATTEMPTS = 3
/** A rotina só retoma mensagens recebidas há pelo menos isto (a entrega em andamento termina sozinha). */
export const PENDING_ROUTING_MIN_AGE_MS = 60_000
const BATCH = 50
const TIME_BUDGET_MS = 40_000

/** Texto avaliado pelo detector de descadastro, como no normalizador: o texto da mensagem ou do botão respondido. */
const optOutTextOf = (message: Pick<IMessage, "tipo" | "conteudo">): string | null => (message.tipo === "text" || message.tipo === "button_reply" ? (message.conteudo?.texto ?? null) : null)

/**
 * Liga a resposta à campanha (`recordCampaignReply`) e avança a etapa para `encaminhar`. Falha = a etapa fica e nada é
 * encaminhado: o agente nunca abre o atendimento sem a campanha da resposta.
 */
export async function attributeInboundReply(companyId: string, conversation: Pick<IConversation, "_id" | "contactId">, message: Pick<IMessage, "_id" | "conteudo" | "enviadaEm">): Promise<boolean> {
    try {
        await recordCampaignReply({ companyId, contactId: conversation.contactId, quotedMessageId: message.conteudo?.citacao?.canalMessageId ?? null, messageId: message._id, at: message.enviadaEm })
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error, conversationId: String(conversation._id) }, "[whatsapp] Falha ao atribuir a resposta à campanha: encaminhamento pendente")
        return false
    }
    await Message.updateOne({ _id: message._id, companyId }, { $set: { encaminhamento: "encaminhar" } })
    return true
}

/**
 * Agente ou regra da carteira. Conversa com o agente esperando o cliente (devolvida ou entregue pela campanha) que ele não
 * assumiu — descadastro ou falha ao abrir o atendimento —: a marca sai antes da regra da carteira (condicional: só a espera
 * sem atendimento aberto). Devolve `false` quando a conversa pode ter ficado sem destino (a marca não saiu ou a regra
 * falhou).
 */
async function routeInbound(companyId: string, conversation: IConversation, message: IMessage, kind: OptOutKind): Promise<boolean> {
    const log = loggerFor({ companyId })
    const context = { conversationId: String(conversation._id) }
    let agentFailed = false
    const agentOutcome = conversation.responsavelId || kind
        ? "fora"
        : await handleInboundForAgent(conversation, message).catch((error: unknown) => {
              log.warn({ err: error, ...context }, "[whatsapp] Falha ao encaminhar ao Agente Atendente")
              agentFailed = true
              return "fora" as const
          })
    if (!conversation.responsavelId && ((kind && isReturnedAwaitingClient(conversation.agente)) || agentFailed)) {
        let released = false
        for (let attempt = 1; attempt <= RELEASE_ATTEMPTS && !released; attempt++) {
            released = await releaseReturnedConversation(companyId, conversation._id, kind ? "opt_out" : "falha").then(
                () => true,
                (error: unknown) => (log.warn({ err: error, ...context, attempt }, "[whatsapp] Falha ao tirar a conversa da espera do agente"), false),
            )
        }
        if (!released) return false
    }
    // `ignorada` (ZC-69, remetente automático): a conversa fica como estava, sem vendedor nem Bolsão.
    if (!conversation.responsavelId && agentOutcome === "fora") {
        try {
            await evaluateConversationOwner(conversation._id, { origem: "inbound" })
        } catch (error) {
            log.warn({ err: error, ...context }, "[whatsapp] Falha ao aplicar a regra da carteira")
            return false
        }
        // Resposta a uma campanha "Agente Atendente" que caiu na carteira: o lead da campanha vai a quem recebeu.
        await assignCampaignLeadsOfReply(companyId, conversation._id, message._id).catch((error: unknown) => log.warn({ err: error, ...context }, "[whatsapp] Falha ao atribuir o lead da campanha"))
    }
    return true
}

/** Encaminha e, com destino garantido, encerra a etapa (`feito`); sem destino, ela fica pendente para a retomada. */
export async function routeAndSettle(companyId: string, conversation: IConversation, message: IMessage, kind: OptOutKind): Promise<boolean> {
    if (!(await routeInbound(companyId, conversation, message, kind))) {
        loggerFor({ companyId }).error({ conversationId: String(conversation._id), messageId: String(message._id) }, "[whatsapp] Encaminhamento da mensagem pendente: a rotina retoma")
        return false
    }
    await Message.updateOne({ _id: message._id, companyId }, { $set: { encaminhamento: "feito" } })
    return true
}

/**
 * Retoma o encaminhamento de uma mensagem gravada da etapa em que parou (sem gravar a mensagem de novo nem repetir
 * descadastro ou funil): atribui à campanha se faltava e encaminha. Devolve se a conversa ficou com destino.
 */
export async function resumeInboundRouting(message: IMessage): Promise<boolean> {
    const companyId = String(message.companyId)
    const conversation = (await Conversation.findById(message.conversationId).lean()) as IConversation | null
    if (!conversation) return false
    if (message.encaminhamento === "atribuir_campanha" && !(await attributeInboundReply(companyId, conversation, message))) return false
    const kind = detectOptOut(optOutTextOf(message), { priceContext: await priceContextFor(conversation, conversation.clientId ?? null) })
    const fresh = ((await Message.findById(message._id).lean()) as IMessage | null) ?? message
    const settled = await routeAndSettle(companyId, conversation, fresh, kind)
    const updated = (await Conversation.findById(conversation._id).lean()) as IConversation | null
    if (updated) await publishConversationUpdated(updated)
    loggerFor({ companyId }).info({ conversationId: String(conversation._id), messageId: String(message._id), settled }, "[whatsapp] Encaminhamento da mensagem retomado")
    return settled
}

/**
 * Rotina `atendimento-encaminhamento-pendente` (a cada minuto): retoma as mensagens recebidas há mais de um minuto com o
 * encaminhamento por terminar (falha transitória do banco, da IA ou da atribuição à campanha), de todas as empresas.
 */
export async function runPendingInboundRouting(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const before = new Date(now.getTime() - PENDING_ROUTING_MIN_AGE_MS)
    const skipped: Types.ObjectId[] = []
    let settled = 0
    let pending = 0
    while (Date.now() < deadline) {
        const rows = (await Message.find({ encaminhamento: { $in: [...PENDING_ROUTING_STAGES] }, direcao: "entrada", recebidaEm: { $lte: before }, _id: { $nin: skipped } })
            .sort({ recebidaEm: 1 })
            .limit(BATCH)
            .lean()) as IMessage[]
        if (!rows.length) break
        for (const row of rows) {
            const ok = await resumeInboundRouting(row).catch((error: unknown) => {
                loggerFor({ companyId: String(row.companyId) }).error({ err: error, messageId: String(row._id) }, "[whatsapp] Falha ao retomar o encaminhamento da mensagem")
                return false
            })
            if (ok) settled += 1
            else {
                pending += 1
                skipped.push(row._id)
            }
        }
        if (rows.length < BATCH) break
    }
    return `Mensagens encaminhadas: ${settled}; ainda pendentes: ${pending}`
}
