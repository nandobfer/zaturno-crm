import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession, type IAgentSession } from "@/lib/db/models/AgentSession"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Quote } from "@/lib/db/models/Quote"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { findScopedConversation } from "@/features/conversations/services/conversation-access"
import { evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { isOptedOut } from "@/features/conversations/services/contact-opt-out"
import { publishConversationUpdated, publishToConversation, recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { agentStages } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import {
    AGENT_SESSION_EVENT,
    RETURN_DISABLED_REASON,
    SALES_AGENT_ACTOR,
    SALES_AGENT_AUDIT_ENTITY,
    handoffReasonLabel,
    type SessionEndReason,
    type SessionStatus,
} from "../constants"
import type { AgentSessionDto, ConversationAgentDto } from "../types"
import { RETURNED_AWAITING_CLIENT_FILTER, canReturnToAgent, carryOverFrom, drawGroup } from "../utils/rules"
import { buildHandoffSummary } from "../utils/summary"
import { openLeadFor, segmentFor } from "./context-service"
import { loadSalesAgentSettings, salesAgentAiAvailability } from "./settings-service"

/**
 * Ciclo de vida do atendimento do Agente Vendedor: abre (pílula de início, conversa "Agente
 * atendendo"), encerra (passagem, conversa assumida, opt-out, mudança de etapa, inatividade ou
 * agente desligado) e "Devolver ao agente". Tudo publica `agent-session-updated` na conversa e
 * `conversation-updated` nas listas.
 */

const END_LABELS: Record<SessionEndReason, string> = {
    passagem: "passagem",
    assumida: "assumida",
    opt_out: "opt-out",
    etapa: "mudança de etapa do lead",
    inatividade: "inatividade (janela de 24 h)",
    desligado: "agente desligado",
    limite_plano: "limite do plano atingido",
    falha: "falha ao abrir o atendimento",
}

export async function findActiveSession(companyId: string | Types.ObjectId, conversationId: string | Types.ObjectId): Promise<IAgentSession | null> {
    await dbConnect()
    return (await AgentSession.findOne({ companyId, conversationId, status: "ativo" }).sort({ iniciadoEm: -1 }).lean()) as IAgentSession | null
}

async function publishSession(conversation: Pick<IConversation, "_id" | "companyId">) {
    await publishToConversation(conversation, AGENT_SESSION_EVENT, { conversationId: String(conversation._id) })
    const fresh = (await Conversation.findById(conversation._id).lean()) as IConversation | null
    if (fresh) await publishConversationUpdated(fresh)
}

export async function openSession(conversation: IConversation, input: { agentName: string; leadId: Types.ObjectId | null; controlPercent: number; campanhaId?: Types.ObjectId | null; aberturaMensagemId?: Types.ObjectId | null; now?: Date }): Promise<IAgentSession> {
    const companyId = String(conversation.companyId)
    const segmento = await segmentFor(companyId, conversation.clientId)
    const grupo = drawGroup(input.controlPercent)
    const now = input.now ?? new Date()
    // Reset com as memórias apagadas (ZC-42): nada herdado de antes dele, nem de sessões de outros números.
    const heranca = conversation.herancaDesde ? { iniciadoEm: { $gte: conversation.herancaDesde } } : {}
    const previous = (await AgentSession.findOne({ companyId: conversation.companyId, contactId: conversation.contactId, ...heranca }).sort({ iniciadoEm: -1 }).select("apresentado qualificacao considerados ferramentas").lean()) as IAgentSession | null
    const session = (await AgentSession.create({
        companyId: conversation.companyId,
        conversationId: conversation._id,
        contactId: conversation.contactId,
        clientId: conversation.clientId,
        leadId: input.leadId,
        filialId: conversation.filialId,
        campanhaId: input.campanhaId ?? null,
        aberturaMensagemId: input.aberturaMensagemId ?? null,
        segmento,
        grupo,
        ...carryOverFrom(previous),
        iniciadoEm: now,
        ultimaMensagemEm: now,
    })).toObject() as IAgentSession
    await Conversation.updateOne({ _id: conversation._id }, { $set: { agente: { status: "atendendo", sessionId: session._id, motivo: null, desde: now }, bolsaoDesde: null, bolsaoMotivo: null } })
    await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "agente_inicio", dados: { agenteNome: input.agentName, grupo, sessionId: String(session._id) } })
    loggerFor({ companyId }).info({ conversationId: String(conversation._id), segmento, grupo }, "[sales-agent] Atendimento aberto")
    await publishSession(conversation)
    return session
}

/**
 * Encerra o atendimento (sem mensagem ao cliente). `passada` mantém a conversa marcada como
 * "Passada pelo agente" até alguém assumir; os demais limpam a marca.
 */
export async function endSession(session: IAgentSession, input: { status: SessionStatus; encerramento: SessionEndReason; motivoTexto?: string | null; userId?: string | null; keepAsHandoff?: boolean }): Promise<void> {
    const now = new Date()
    const updated = await AgentSession.findOneAndUpdate(
        { _id: session._id, status: "ativo" },
        { $set: { status: input.status, encerramento: input.encerramento, encerradoEm: now, encerradoPor: input.userId && Types.ObjectId.isValid(input.userId) ? new Types.ObjectId(input.userId) : null, "turno.token": null } },
        { returnDocument: "after" },
    ).lean()
    if (!updated) return
    const conversation = { _id: session.conversationId, companyId: session.companyId }
    if (input.keepAsHandoff) {
        await Conversation.updateOne({ _id: session.conversationId, "agente.sessionId": session._id }, { $set: { "agente.status": "passada", "agente.motivo": input.motivoTexto ?? null, "agente.desde": now } })
    } else {
        await Conversation.updateOne({ _id: session.conversationId, "agente.sessionId": session._id }, { $set: { agente: null } })
        await recordConversationEvent({ companyId: session.companyId, conversationId: session.conversationId, tipo: "agente_encerrado", dados: { motivo: input.motivoTexto ?? END_LABELS[input.encerramento], encerramento: input.encerramento }, userId: input.userId && Types.ObjectId.isValid(input.userId) ? input.userId : null })
    }
    await publishSession(conversation)
}

/**
 * Alguém assumiu (ou recebeu) a conversa: o agente para na hora — a resposta em preparo é
 * descartada (o token do turno some) — e o atendimento encerra com "Assumida por {pessoa}", com o
 * resumo, sem mensagem ao cliente. Conversa já passada — ou devolvida ao agente e ainda sem
 * mensagem do cliente —: só sai a marca.
 */
export async function onConversationTaken(companyId: string, conversationId: Types.ObjectId | string, userId: string): Promise<void> {
    await dbConnect()
    const session = await findActiveSession(companyId, conversationId)
    if (!session) {
        await Conversation.updateOne({ _id: conversationId, companyId, $or: [{ "agente.status": "passada" }, { ...RETURNED_AWAITING_CLIENT_FILTER }] }, { $set: { agente: null } })
        return
    }
    const nome = (await userDisplayNames([userId])).get(userId) ?? "uma pessoa"
    const motivoTexto = `Assumida por ${nome}`
    await recordTakeoverSummary(companyId, session, motivoTexto)
    await endSession(session, { status: "assumido", encerramento: "assumida", motivoTexto, userId })
}

/** Resumo do agente quando uma pessoa interrompe o atendimento (assumir ou responder fora do CRM), sem mensagem ao cliente. */
async function recordTakeoverSummary(companyId: string, session: IAgentSession, motivoTexto: string): Promise<void> {
    const products = (session.escolhidos ?? []).map((item) => ({ nome: item.nome, quantidade: item.quantidade, ofertaExtra: item.ofertaExtra }))
    const summary = buildHandoffSummary({
        motivo: motivoTexto,
        segmento: session.segmento,
        grupo: session.grupo,
        qualificacao: session.qualificacao,
        considerados: [],
        escolhidos: products,
        jogadas: session.jogadas,
        perfilIndisponivel: session.perfilIndisponivel,
        frota: [],
        semCliente: !session.clientId,
        indisponivel: false,
        cotacao: null,
    })
    await AgentSession.updateOne({ _id: session._id }, { $set: { resumo: summary } })
    await recordConversationEvent({ companyId, conversationId: session.conversationId, tipo: "agente_resumo", dados: { sessionId: String(session._id), motivo: motivoTexto, texto: summary.texto, semCliente: !session.clientId, produtos: products } })
}

export type PhoneReplyRule = { modo: "passar_vendedor" | "pausar_turno" | "pausar_tempo"; minutos: number }

/**
 * Alguém respondeu pelo celular, fora do CRM (WhatsApp Web; Meta só pelo eco de coexistência). Conta como resposta humana.
 *
 * Com "Parar de responder quando uma pessoa responder" ligado (ZC-51, `assuntos.pararAoResponder`), a regra da empresa
 * vale para os dois canais e substitui a R4: o atendimento encerra com "Respondida pelo celular" (Resumo, pilúla e
 * auditoria) e a conversa segue a regra da carteira — vendedor do cliente quando elegível, senão Bolsão (sem cliente:
 * "Não identificado").
 *
 * Desligado, WhatsApp Web (ZC-47, R4 — dono, 25/11/2026) segue a regra da instância; sem regra (`null`, Meta) nada muda:
 * - `passar_vendedor` (padrão): encerra o atendimento do agente com "Respondida pelo celular" e a conversa fica
 *   "Aguardando vendedor" (`agente.status = passada`) até alguém assumir ou devolver ao agente;
 * - `pausar_turno`: descarta a resposta em preparo; o agente volta na próxima mensagem do cliente;
 * - `pausar_tempo`: descarta a resposta em preparo e o agente fica sem responder até `agentePausadoAte`.
 * Conversa com responsável não muda (o agente já não responde).
 */
export async function onPhoneReply(companyId: string, conversationId: Types.ObjectId | string, rule: PhoneReplyRule | null, now = new Date()): Promise<void> {
    await dbConnect()
    const conversation = (await Conversation.findOne({ _id: conversationId, companyId }).lean()) as IConversation | null
    if (!conversation || conversation.responsavelId) return
    const settings = await loadSalesAgentSettings(companyId)
    const session = await findActiveSession(companyId, conversation._id)
    if (settings.config.assuntos.pararAoResponder) {
        // Só há o que parar com o agente ligado e envolvido na conversa (atendendo, ou devolvida esperando o cliente);
        // fora disso a resposta só fica registrada — sem selo, regra da carteira nem auditoria em nome do agente.
        const withAgent = Boolean(session) || conversation.agente?.status === "atendendo"
        if (settings.ativo && withAgent) await handOffOnHumanReply(companyId, conversation, session, now)
        return
    }
    if (!rule) return
    const motivoTexto = PHONE_REPLY_REASON
    if (rule.modo === "passar_vendedor") {
        if (session) await endSession(session, { status: "passado", encerramento: "passagem", motivoTexto, keepAsHandoff: true })
        else if (conversation.agente?.status !== "passada") {
            await Conversation.updateOne({ _id: conversation._id, responsavelId: null }, { $set: { agente: { status: "passada", sessionId: null, motivo: motivoTexto, desde: now } } })
            await publishSession({ _id: conversation._id, companyId: conversation.companyId })
        }
    } else {
        if (session) await AgentSession.updateOne({ _id: session._id }, { $set: { "turno.token": null } })
        if (rule.modo === "pausar_tempo") {
            await Conversation.updateOne({ _id: conversation._id }, { $set: { agentePausadoAte: new Date(now.getTime() + Math.max(1, rule.minutos) * 60_000) } })
        }
    }
    loggerFor({ companyId }).info({ conversationId: String(conversation._id), modo: rule.modo }, "[sales-agent] Resposta pelo celular")
}

const PHONE_REPLY_REASON = "Respondida pelo celular"

/**
 * ZC-51: o agente para e a conversa vai ao destino da regra da carteira. A marca `passada` entra ANTES da regra (conversa
 * devolvida ao agente ficaria fora dela) e segue como na passagem do agente ("Passada pelo agente" com o vendedor ou no
 * Bolsão) — nunca "aguardando vendedor" sem destino.
 */
async function handOffOnHumanReply(companyId: string, conversation: IConversation, session: IAgentSession | null, now: Date): Promise<void> {
    const log = loggerFor({ companyId })
    if (session) {
        await recordTakeoverSummary(companyId, session, PHONE_REPLY_REASON)
        await endSession(session, { status: "passado", encerramento: "passagem", motivoTexto: PHONE_REPLY_REASON, keepAsHandoff: true })
    } else if (conversation.agente?.status !== "passada") {
        await Conversation.updateOne({ _id: conversation._id, responsavelId: null }, { $set: { agente: { status: "passada", sessionId: null, motivo: PHONE_REPLY_REASON, desde: now } } })
    }
    let falhaRegra = false
    const outcome = await evaluateConversationOwner(conversation._id, { origem: "agente" }).catch((error: unknown) => {
        falhaRegra = true
        log.error({ err: error, conversationId: String(conversation._id) }, "[sales-agent] Falha ao aplicar a regra da carteira na resposta humana")
        return "inalterada" as const
    })
    const fresh = (await Conversation.findById(conversation._id).lean()) as IConversation | null
    // Sem responsável nem Bolsão (falha da regra): `sem_destino` — a próxima mensagem do cliente aplica a regra de novo.
    const destino = fresh?.responsavelId ? "vendedor" : fresh?.bolsaoDesde ? "bolsao" : "sem_destino"
    await recordAudit({
        companyId,
        userId: SALES_AGENT_ACTOR,
        entidade: SALES_AGENT_AUDIT_ENTITY,
        entidadeId: String(session?._id ?? conversation._id),
        acao: "ATRIBUIR",
        depois: { conversationId: String(conversation._id), motivo: PHONE_REPLY_REASON, destino, vendedorId: fresh?.responsavelId ? String(fresh.responsavelId) : null, bolsaoMotivo: fresh?.bolsaoMotivo ?? null, ...(falhaRegra ? { falhaRegra: true } : {}) },
    })
    if (!session) await publishSession({ _id: conversation._id, companyId: conversation.companyId })
    if (destino === "sem_destino") log.warn({ conversationId: String(conversation._id), outcome, falhaRegra }, "[sales-agent] Resposta humana fora do CRM: conversa ficou sem destino")
    else log.info({ conversationId: String(conversation._id), destino, outcome }, "[sales-agent] Resposta humana fora do CRM: agente parou")
}

/**
 * Conversa devolvida ao agente que deixou de ser dele antes de o cliente escrever (opt-out, etapa
 * do lead, agente desligado): a marca sai com a pílula de encerramento. Quem chama aplica a regra
 * da carteira depois. Devolve `false` quando a conversa não estava devolvida.
 */
export async function releaseReturnedConversation(companyId: string, conversationId: Types.ObjectId | string, encerramento: SessionEndReason): Promise<boolean> {
    const updated = await Conversation.findOneAndUpdate({ _id: conversationId, companyId, ...RETURNED_AWAITING_CLIENT_FILTER }, { $set: { agente: null } }, { returnDocument: "after" }).lean()
    if (!updated) return false
    await recordConversationEvent({ companyId, conversationId, tipo: "agente_encerrado", dados: { motivo: END_LABELS[encerramento], encerramento } })
    loggerFor({ companyId }).info({ conversationId: String(conversationId), encerramento }, "[sales-agent] Conversa devolvida saiu do agente antes da mensagem do cliente")
    await publishSession({ _id: updated._id, companyId: updated.companyId })
    return true
}

/**
 * Campanha com alocação "Agente Atendente" (ZC-90): no envio, a conversa sem responsável fica com o agente como a
 * devolvida que espera o cliente ("Agente atendendo" sem atendimento aberto, fora do Bolsão e da carteira). Conversa
 * no Bolsão ou aguardando o vendedor (`passada`) também passa ao agente; com responsável ou atendimento aberto, nada
 * muda. A marca guarda a campanha (`agente.campanhaId`), o que a distingue da devolução manual. A devolução manual que
 * ainda espera o cliente fica como está (sem campanha na marca), para um envio seguinte de outra campanha não a tirar.
 * Devolve `true` quando a conversa ficou (ou já estava) com o agente esperando o cliente.
 */
export async function handToAgentForCampaign(companyId: string, conversationId: Types.ObjectId | string, campanhaId: Types.ObjectId | string, now = new Date()): Promise<boolean> {
    const updated = await Conversation.findOneAndUpdate(
        { _id: conversationId, companyId, responsavelId: null, $or: [{ agente: null }, { "agente.status": "passada" }, { ...RETURNED_AWAITING_CLIENT_FILTER, "agente.campanhaId": { $ne: null } }] },
        { $set: { agente: { status: "atendendo", sessionId: null, motivo: null, desde: now, campanhaId: new Types.ObjectId(String(campanhaId)) }, bolsaoDesde: null, bolsaoMotivo: null, updatedAt: now } },
        { returnDocument: "after" },
    ).lean()
    if (!updated) {
        const manual = await Conversation.findOne({ _id: conversationId, companyId, responsavelId: null, ...RETURNED_AWAITING_CLIENT_FILTER, "agente.campanhaId": null }).select("_id").lean()
        return Boolean(manual)
    }
    await publishToConversation(updated as IConversation, AGENT_SESSION_EVENT, { conversationId: String(updated._id) })
    return true
}

/**
 * Envio seguinte de uma campanha com outra alocação ("Por filial" ou "Manual", ZC-90): a espera criada por uma campanha
 * "Agente Atendente" sai, para a regra da carteira e a reserva da nova campanha valerem. A devolução manual (sem
 * `agente.campanhaId`) e o atendimento aberto não mudam. Devolve `true` quando a marca saiu.
 */
export async function releaseCampaignHandover(companyId: string, conversationId: Types.ObjectId | string): Promise<boolean> {
    const updated = await Conversation.findOneAndUpdate({ _id: conversationId, companyId, ...RETURNED_AWAITING_CLIENT_FILTER, "agente.campanhaId": { $ne: null } }, { $set: { agente: null } }, { returnDocument: "after" }).lean()
    if (!updated) return false
    loggerFor({ companyId }).info({ conversationId: String(conversationId) }, "[sales-agent] Espera da campanha \"Agente Atendente\" substituída pelo envio de outra campanha")
    await publishSession({ _id: updated._id, companyId: updated.companyId })
    return true
}

/** Agente desligado: cada conversa com o agente (inclusive as devolvidas) segue a regra de destino (vendedor ou Bolsão). */
export async function closeAllSessionsOnDisable(companyId: string): Promise<number> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const sessions = (await AgentSession.find({ companyId: id, status: "ativo" }).lean()) as IAgentSession[]
    const returned = (await Conversation.find({ companyId: id, ...RETURNED_AWAITING_CLIENT_FILTER }).select("_id").lean()) as Array<Pick<IConversation, "_id">>
    const evaluate = (conversationId: Types.ObjectId) =>
        evaluateConversationOwner(conversationId, { origem: "devolucao" }).catch((error: unknown) =>
            loggerFor({ companyId }).warn({ err: error, conversationId: String(conversationId) }, "[sales-agent] Falha ao aplicar a regra da carteira ao desligar"),
        )
    for (const session of sessions) {
        await endSession(session, { status: "encerrado", encerramento: "desligado" })
        await evaluate(session.conversationId)
    }
    for (const conversation of returned) {
        if (await releaseReturnedConversation(companyId, conversation._id, "desligado")) await evaluate(conversation._id)
    }
    return sessions.length + returned.length
}

// ── Atendimento: estado do agente na conversa e "Devolver ao agente" ────────

async function returnState(companyId: string, conversation: IConversation): Promise<{ ligado: boolean; podeDevolver: boolean; bloqueio: string | null }> {
    const [settings, ia, lead, contact, board] = await Promise.all([
        loadSalesAgentSettings(companyId),
        salesAgentAiAvailability(),
        openLeadFor(companyId, conversation),
        Contact.findOne({ _id: conversation.contactId, companyId }).lean(),
        getFunnelBoard(companyId),
    ])
    const ligado = settings.ativo && ia.available
    const optOut = contact ? await isOptedOut(companyId, contact) : false
    const openQuote = lead ? Boolean(await Quote.exists({ companyId, leadId: lead._id, status: "aberta" })) : false
    const pode = canReturnToAgent({ agentOn: ligado, leadStage: lead?.etapa ?? null, optOut, agentStages: agentStages(board) }) && !openQuote
    return { ligado, podeDevolver: pode, bloqueio: pode ? null : !ligado ? "O agente está desligado." : optOut ? "O contato pediu para não receber mensagens." : RETURN_DISABLED_REASON }
}

/**
 * Quem pode "Devolver ao agente": o responsável (com `conversations.take`) ou, na conversa de
 * outra pessoa, quem tem `conversations.reply_others`. Sem responsável, ninguém.
 */
export function canReturnConversation(ctx: Pick<CompanyContext, "can" | "auth">, conversation: Pick<IConversation, "responsavelId">): boolean {
    if (!conversation.responsavelId) return false
    const isOwner = String(conversation.responsavelId) === ctx.auth.userId
    return isOwner ? ctx.can("conversations.take") : ctx.can("conversations.reply_others")
}

export async function getConversationAgent(ctx: CompanyContext, conversationId: string): Promise<ConversationAgentDto> {
    const conversation = await findScopedConversation(ctx, conversationId)
    const [settings, state, session] = await Promise.all([
        loadSalesAgentSettings(ctx.companyId),
        returnState(ctx.companyId, conversation),
        AgentSession.findOne({ companyId: ctx.companyId, conversationId: conversation._id }).sort({ iniciadoEm: -1 }).lean() as Promise<IAgentSession | null>,
    ])
    const canReturn = canReturnConversation(ctx, conversation)
    return {
        status: conversation.agente?.status ?? null,
        motivo: conversation.agente?.motivo ?? null,
        agenteNome: settings.config.geral.nome || null,
        ligado: state.ligado,
        podeDevolver: canReturn && state.podeDevolver,
        devolverBloqueio: !canReturn ? "Só o responsável pela conversa pode devolver ao agente." : state.bloqueio,
        podeVerDevolver: canReturn,
        sessao: session ? await toSessionDto(session) : null,
    }
}

/**
 * "Devolver ao agente" (responsável da conversa, agente ligado, lead em Prospecção ou Lead, sem
 * opt-out nem cotação aberta): a conversa fica sem responsável e, na hora, "Agente atendendo"
 * (sem atendimento aberto e sem prazo, fora do Bolsão e da carteira). O agente responde na próxima
 * mensagem do cliente, com o histórico como contexto; só então o atendimento abre e a janela de
 * 24 h passa a contar.
 */
export async function returnToAgent(ctx: CompanyContext, conversationId: string): Promise<void> {
    if (!ctx.can("conversations.take") && !ctx.can("conversations.reply_others")) throw new DomainError(403, "Você não tem permissão para devolver conversas")
    const conversation = await findScopedConversation(ctx, conversationId)
    if (!canReturnConversation(ctx, conversation)) throw new DomainError(409, "Só o responsável pela conversa pode devolver ao agente", "NOT_OWNER")
    const state = await returnState(ctx.companyId, conversation)
    if (!state.podeDevolver) throw new DomainError(409, state.bloqueio ?? RETURN_DISABLED_REASON, "AGENT_RETURN_BLOCKED")
    const updated = await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId: ctx.companyId, responsavelId: conversation.responsavelId },
        { $set: { responsavelId: null, assumidaEm: null, agente: { status: "atendendo", sessionId: null, motivo: null, desde: new Date() }, bolsaoDesde: null, bolsaoMotivo: null, updatedAt: new Date() } },
        { returnDocument: "after" },
    ).lean()
    if (!updated) throw new DomainError(409, "A conversa mudou de responsável. Atualize e tente novamente.", "ALREADY_TAKEN")
    await recordConversationEvent({ companyId: ctx.companyId, conversationId: conversation._id, tipo: "agente_devolvida", userId: ctx.auth.userId })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: SALES_AGENT_AUDIT_ENTITY, entidadeId: String(conversation._id), acao: "DEVOLVER", antes: { responsavelId: String(conversation.responsavelId) }, depois: { responsavelId: null, agente: true } })
    await publishToConversation(conversation, "conversation-released", { conversationId: String(conversation._id) })
    await publishSession(conversation)
}

export async function toSessionDto(session: IAgentSession, contato = ""): Promise<AgentSessionDto> {
    const quote = session.quoteId ? await Quote.findById(session.quoteId).select("codigo").lean() : null
    const end = session.encerradoEm ? new Date(session.encerradoEm) : null
    return {
        id: String(session._id),
        conversationId: String(session.conversationId),
        contato,
        status: session.status,
        segmento: session.segmento,
        grupo: session.grupo,
        iniciadoEm: new Date(session.iniciadoEm).toISOString(),
        encerradoEm: end ? end.toISOString() : null,
        duracaoMin: end ? Math.max(0, Math.round((end.getTime() - new Date(session.iniciadoEm).getTime()) / 60_000)) : null,
        mensagens: (session.contadores?.mensagensCliente ?? 0) + (session.contadores?.mensagensAgente ?? 0),
        qualificacao: session.qualificacao.map((info) => ({ informacao: info.informacao, valor: info.valor, origem: info.origem, confirmada: info.confirmada })),
        escolhidos: session.escolhidos.map((item) => ({ productId: String(item.productId), nome: item.nome, quantidade: item.quantidade, ofertaExtra: item.ofertaExtra })),
        jogadas: session.jogadas.map((play) => ({ jogada: play.jogada, situacao: play.situacao, motivo: play.motivo, detalhe: play.detalhe })),
        motivo: session.motivo,
        motivoTexto: session.motivo ? handoffReasonLabel(session.motivo, session.assunto) : null,
        destino: session.destino ? { tipo: session.destino.tipo, nome: session.destino.nome } : null,
        encerramento: session.encerramento,
        cotacao: quote ? { id: String(quote._id), codigo: quote.codigo ?? null } : null,
        perfilIndisponivel: session.perfilIndisponivel,
        resumo: session.resumo,
    }
}
