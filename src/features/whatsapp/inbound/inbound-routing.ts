import { randomUUID } from "crypto"
import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage, type InboundRoutingStage } from "@/lib/db/models/Message"
import { loggerFor } from "@/lib/logger"
import { consentReply, detectOptOut, OPT_OUT_CONFIRMATION } from "@/features/conversations/utils/opt-out"
import { publishConversationUpdated } from "@/features/conversations/services/conversation-events"
import { evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { handleInboundForAgent } from "@/features/sales-agent/services/turn-service"
import { releaseReturnedConversation } from "@/features/sales-agent/services/session-service"
import { isReturnedAwaitingClient } from "@/features/sales-agent/utils/rules"
import { assignCampaignLeadsOfReply } from "@/features/campaigns/services/campaign-lead-owner"
import { recordCampaignReply } from "@/features/campaigns/dispatch/reply-attribution"
import { settleOpportunity, settleOrigin } from "@/features/marketing/services/recovery-service"
import { applyOptOut, optOutOrigin, priceContextFor } from "../services/opt-out-service"
import { sendOutbound } from "../outbound"

/**
 * Encaminhamento da mensagem recebida (ZC-90), em etapas gravadas na mensagem (`IMessage.encaminhamento`):
 * `descadastro` (aplicar descadastro/consentimento) → `atribuir_campanha` (ligar a resposta à campanha) → `encaminhar`
 * (Agente Atendente ou regra da carteira) → `feito`. Cada etapa só avança quando terminou, e só quem tem a reserva vigente
 * (`encaminhamentoReserva`, com expiração) executa e avança: um executor por vez, mesmo com a rotina e a reentrega ao mesmo
 * tempo. O que parou no meio é retomado da etapa gravada — pela rotina `atendimento-encaminhamento-pendente` ou pela
 * reentrega do evento —, sem depender do provedor reenviar.
 */

export type OptOutKind = ReturnType<typeof detectOptOut>

/** Saída já aceita pelo canal (o webhook de status só avança: enviada → entregue → lida). */
const SENT_STATUSES: readonly string[] = ["enviada", "entregue", "lida"]
/** Estados anteriores ao aceite do canal: os únicos que o resultado da tentativa pode atualizar. */
const UNSENT_STATUSES = ["enviando", "falha"] as const

/** Etapas que ainda pedem retomada. */
export const PENDING_ROUTING_STAGES: readonly InboundRoutingStage[] = ["descadastro", "atribuir_campanha", "encaminhar"]

const RELEASE_ATTEMPTS = 3
/** Validade da reserva de quem executa as etapas: depois disso, outro executor pode retomar. */
export const ROUTING_CLAIM_MS = 120_000
/** A rotina só retoma mensagens recebidas há pelo menos isto (a entrega em andamento termina sozinha). */
export const PENDING_ROUTING_MIN_AGE_MS = 60_000
const BATCH = 50
const TIME_BUDGET_MS = 40_000

type RoutingMessage = Pick<IMessage, "_id" | "companyId">

/** Reserva nova (gravada junto com a mensagem na entrega, ou tomada na retomada). */
export const newRoutingClaim = (now: Date = new Date()) => ({ token: randomUUID(), ate: new Date(now.getTime() + ROUTING_CLAIM_MS) })

/** Texto avaliado pelo detector de descadastro, como no normalizador: o texto da mensagem ou do botão respondido. */
const optOutTextOf = (message: Pick<IMessage, "tipo" | "conteudo">): string | null => (message.tipo === "text" || message.tipo === "button_reply" ? (message.conteudo?.texto ?? null) : null)

/** Avança a etapa só com a reserva vigente; `feito` solta a reserva. Devolve `false` se a reserva já não é deste executor. */
export async function advanceRouting(message: RoutingMessage, from: InboundRoutingStage, to: InboundRoutingStage, token: string): Promise<boolean> {
    const result = await Message.updateOne(
        { _id: message._id, companyId: message.companyId, encaminhamento: from, "encaminhamentoReserva.token": token },
        { $set: { encaminhamento: to, ...(to === "feito" ? { encaminhamentoReserva: null } : {}) } },
    )
    return Boolean(result?.modifiedCount)
}

/** Solta a reserva (falha numa etapa): a próxima retomada não precisa esperar a expiração. */
export async function releaseRoutingClaim(message: RoutingMessage, token: string): Promise<void> {
    await Message.updateOne({ _id: message._id, companyId: message.companyId, "encaminhamentoReserva.token": token }, { $set: { encaminhamentoReserva: null } })
}

/** Toma a reserva da mensagem pendente (livre ou vencida), de forma atômica. `null` = outro executor está nela. */
async function claimRouting(message: RoutingMessage, now: Date): Promise<{ message: IMessage; token: string } | null> {
    const claim = newRoutingClaim(now)
    const claimed = (await Message.findOneAndUpdate(
        { _id: message._id, companyId: message.companyId, encaminhamento: { $in: [...PENDING_ROUTING_STAGES] }, $or: [{ encaminhamentoReserva: null }, { "encaminhamentoReserva.ate": { $lt: now } }] },
        { $set: { encaminhamentoReserva: claim } },
        { returnDocument: "after" },
    ).lean()) as IMessage | null
    return claimed ? { message: claimed, token: claim.token } : null
}

/**
 * Confirmação automática de descadastro/consentimento: gravada no histórico e enviada pelo número da conversa (o que
 * recebeu). Ligada à mensagem de entrada por uma chave estável (ZC-90): a retomada reaproveita o mesmo registro de saída
 * (e o texto dele) e a mesma chave de idempotência do `sendOutbound`, que devolve o resultado guardado em vez de enviar
 * de novo — o cliente recebe uma confirmação só e o histórico tem uma saída só.
 */
export async function sendSystemReply(conversation: IConversation, celular: string, texto: string, inboundMessageId: Types.ObjectId) {
    const idempotencyKey = `optout-confirm:${String(inboundMessageId)}`
    const now = new Date()
    const reply = (await Message.findOneAndUpdate(
        { companyId: conversation.companyId, conversationId: conversation._id, idempotencyKey },
        { $setOnInsert: { companyId: conversation.companyId, conversationId: conversation._id, idempotencyKey, direcao: "saida", autor: "sistema", tipo: "text", conteudo: { texto }, status: "enviando", enviadaEm: now } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IMessage
    const text = reply.conteudo?.texto ?? texto
    // Já aceita pelo canal (enviada, entregue ou lida): não envia de novo. O resultado da tentativa só atualiza estados
    // anteriores ao aceite (`enviando`, `falha`) — o status vindo do webhook nunca é rebaixado.
    if (!SENT_STATUSES.includes(reply.status)) {
        const result = await sendOutbound({ to: celular, payload: { type: "text", text }, idempotencyKey, messageId: String(reply._id), correlationId: String(conversation._id), companyId: String(conversation.companyId), whatsappNumberId: conversation.whatsappNumberId ? String(conversation.whatsappNumberId) : null, origem: "automatico" })
        await Message.updateOne(
            { _id: reply._id, status: { $in: [...UNSENT_STATUSES] } },
            result.status === "sent"
                ? { $set: { status: "enviada", canalMessageId: result.providerMessageId, erro: null } }
                : { $set: { status: "falha", erro: { code: result.errorCode, message: result.errorMessage, retryable: result.retryable } } },
        )
    }
    // Resumo só se a confirmação ainda for a última mensagem (na retomada, outra pode ter chegado depois): nenhuma
    // mensagem posterior no resumo e nenhuma entrada do cliente que chegou ao CRM depois dela (`ultimaEntradaEm`, em
    // milissegundos — a Meta informa a entrada em segundos inteiros). `ultimoOutboundEm` nunca volta no tempo.
    await Conversation.updateOne(
        {
            _id: conversation._id,
            $and: [
                { $or: [{ ultimaMensagemEm: null }, { ultimaMensagemEm: { $lte: reply.enviadaEm } }] },
                { $or: [{ ultimaEntradaEm: null }, { ultimaEntradaEm: { $lte: reply.enviadaEm } }] },
            ],
        },
        { $set: { ultimaMensagemEm: reply.enviadaEm, ultimaMensagemPrevia: text.slice(0, 140), ultimaMensagemTipo: "text", vez: "cliente" } },
    )
    await Conversation.updateOne({ _id: conversation._id, $or: [{ ultimoOutboundEm: null }, { ultimoOutboundEm: { $lt: reply.enviadaEm } }] }, { $set: { ultimoOutboundEm: reply.enviadaEm } })
}

/** Descadastro/consentimento da mensagem: grava o opt-out e envia a confirmação (a mesma regra da entrega). */
export async function applyInboundOptOut(companyId: string, conversation: IConversation, contact: IContact, messageId: Types.ObjectId, kind: NonNullable<OptOutKind>, celular: string): Promise<void> {
    await applyOptOut({ companyId, contact, conversation, kind, messageId })
    const reply = kind === "consentimento" ? consentReply(await optOutOrigin(companyId, contact.clientId ?? null)) : OPT_OUT_CONFIRMATION
    await sendSystemReply(conversation, celular, reply, messageId)
}

/**
 * Liga a resposta à campanha (`recordCampaignReply`) e avança a etapa para `encaminhar`. Falha = a etapa fica e nada é
 * encaminhado: o agente nunca abre o atendimento sem a campanha da resposta.
 */
export async function attributeInboundReply(companyId: string, conversation: Pick<IConversation, "_id" | "contactId">, message: Pick<IMessage, "_id" | "companyId" | "conteudo" | "enviadaEm" | "recebidaEm">, token: string): Promise<boolean> {
    try {
        await recordCampaignReply({ companyId, contactId: conversation.contactId, quotedMessageId: message.conteudo?.citacao?.canalMessageId ?? null, messageId: message._id, at: message.enviadaEm, receivedAt: message.recebidaEm ?? null })
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error, conversationId: String(conversation._id) }, "[whatsapp] Falha ao atribuir a resposta à campanha: encaminhamento pendente")
        await releaseRoutingClaim(message, token)
        return false
    }
    return advanceRouting(message, "atribuir_campanha", "encaminhar", token)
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

/** Encaminha e, com destino garantido, encerra a etapa (`feito`); sem destino, solta a reserva e fica pendente. */
export async function routeAndSettle(companyId: string, conversation: IConversation, message: IMessage, kind: OptOutKind, token: string): Promise<boolean> {
    if (!(await routeInbound(companyId, conversation, message, kind))) {
        loggerFor({ companyId }).error({ conversationId: String(conversation._id), messageId: String(message._id) }, "[whatsapp] Encaminhamento da mensagem pendente: a rotina retoma")
        await releaseRoutingClaim(message, token)
        return false
    }
    return advanceRouting(message, "encaminhar", "feito", token)
}

/**
 * Retoma o encaminhamento de uma mensagem gravada da etapa em que parou, com a reserva tomada antes de qualquer efeito
 * (sem reserva — outro executor nela —, não faz nada): aplica o descadastro se faltava, liga à campanha se faltava e
 * encaminha. Não grava a mensagem de novo; o lead só é resolvido se a entrega parou antes disso (ZC-93). Devolve se a conversa ficou com destino.
 */
export async function resumeInboundRouting(message: RoutingMessage, now: Date = new Date()): Promise<boolean> {
    const companyId = String(message.companyId)
    const claimed = await claimRouting(message, now)
    if (!claimed) return false
    const { token } = claimed
    let current = claimed.message
    try {
        const conversation = (await Conversation.findById(current.conversationId).lean()) as IConversation | null
        if (!conversation) {
            await releaseRoutingClaim(current, token)
            return false
        }
        const kind = detectOptOut(optOutTextOf(current), { priceContext: await priceContextFor(conversation, conversation.clientId ?? null) })
        if (current.encaminhamento === "descadastro") {
            const contact = (await Contact.findOne({ _id: conversation.contactId, companyId }).lean()) as IContact | null
            if (kind && contact?.celular) await applyInboundOptOut(companyId, conversation, contact, current._id, kind, contact.celular)
            // Oportunidade que a entrega não chegou a resolver (ZC-93); já resolvida, não faz nada.
            await settleOpportunity(current, contact, { skip: Boolean(kind) })
            if (!(await advanceRouting(current, "descadastro", "atribuir_campanha", token))) return false
            current = { ...current, encaminhamento: "atribuir_campanha" }
        }
        if (current.encaminhamento === "atribuir_campanha" && !(await attributeInboundReply(companyId, conversation, current, token))) return false
        const fresh = ((await Message.findById(current._id).lean()) as IMessage | null) ?? current
        const settled = await routeAndSettle(companyId, conversation, fresh, kind, token)
        if (fresh.marketing?.estado === "pendente") await settleOrigin(fresh._id, fresh.companyId, { recovering: true, now })
        const updated = (await Conversation.findById(conversation._id).lean()) as IConversation | null
        if (updated) await publishConversationUpdated(updated)
        loggerFor({ companyId }).info({ conversationId: String(conversation._id), messageId: String(current._id), settled }, "[whatsapp] Encaminhamento da mensagem retomado")
        return settled
    } catch (error) {
        await releaseRoutingClaim(current, token).catch(() => undefined)
        throw error
    }
}

/** Ponto de retomada entre os ciclos da rotina (processo único do agendador): a última empresa atendida. */
let companyCursor: string | null = null

/** Testes: volta o ponto de retomada ao início. */
export function resetPendingRoutingCursor() {
    companyCursor = null
}

/**
 * Rotina `atendimento-encaminhamento-pendente` (a cada minuto): retoma as mensagens recebidas há mais de um minuto com o
 * encaminhamento por terminar (falha transitória do banco, da IA, do descadastro ou da atribuição à campanha), das
 * empresas ativas. Justa entre empresas: um lote de cada por vez (rodízio), começando depois da última empresa atendida
 * no ciclo anterior — uma empresa com muitas pendências não impede as outras. Mensagem com a reserva vigente de outro
 * executor fica para a próxima rodada.
 */
export async function runPendingInboundRouting(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const before = new Date(now.getTime() - PENDING_ROUTING_MIN_AGE_MS)
    const companies = ((await Company.find({ ativa: true }).select({ _id: 1 }).lean()) as Array<{ _id: Types.ObjectId }>).sort((a, b) => String(a._id).localeCompare(String(b._id)))
    const start = companyCursor ? companies.findIndex((company) => String(company._id) > companyCursor!) : 0
    const turn = start > 0 ? [...companies.slice(start), ...companies.slice(0, start)] : companies
    const skipped = new Map<string, Types.ObjectId[]>()
    let active = turn
    let settled = 0
    let pending = 0
    while (active.length && Date.now() < deadline) {
        const next: typeof active = []
        for (const company of active) {
            if (Date.now() >= deadline) break
            const id = String(company._id)
            const ignored = skipped.get(id) ?? []
            const rows = (await Message.find({ companyId: company._id, encaminhamento: { $in: [...PENDING_ROUTING_STAGES] }, recebidaEm: { $lte: before }, direcao: "entrada", _id: { $nin: ignored } })
                .sort({ recebidaEm: 1 })
                .limit(BATCH)
                .lean()) as IMessage[]
            companyCursor = id
            for (const row of rows) {
                const ok = await resumeInboundRouting(row, now).catch((error: unknown) => {
                    loggerFor({ companyId: String(row.companyId) }).error({ err: error, messageId: String(row._id) }, "[whatsapp] Falha ao retomar o encaminhamento da mensagem")
                    return false
                })
                if (ok) settled += 1
                else {
                    pending += 1
                    ignored.push(row._id)
                }
            }
            skipped.set(id, ignored)
            if (rows.length === BATCH) next.push(company)
        }
        active = next
    }
    return `Mensagens encaminhadas: ${settled}; ainda pendentes: ${pending}`
}
