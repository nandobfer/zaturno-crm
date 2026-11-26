import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { Conversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { HISTORY_SYNC_ACTIVE_STATUSES, WhatsAppWebHistorySync, WhatsAppWebInstance, type IWhatsAppWebHistorySync, type IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { canonicalizeChannelNumber } from "@/features/clients/utils/phone"
import { messagePreviewText, previewKind } from "@/features/conversations/utils/message-text"
import { routeInboundInCompany } from "../../inbound/routing"
import { isConversationJid, normalizeWebInbound } from "../../inbound/web-normalizer"
import { connectionStateOf, jidNumber, WHATSAPP_WEB_AUDIT_ENTITY, WHATSAPP_WEB_DISCONNECTED, WHATSAPP_WEB_DISCONNECTED_MESSAGE } from "../constants"
import { chatJidOf, parseEvolutionMessage } from "../message"
import type { WhatsAppWebHistorySyncDto } from "../types"
import { evolution, EvolutionError } from "./client"
import { loadInstance, publishInstance } from "./instances"

/**
 * "Sincronizar histórico" de uma instância de WhatsApp Web (ZC-47). Importa as conversas individuais e as mensagens que
 * o WhatsApp disponibilizou à Evolution (`findChats` + `findMessages`, a instância pede o histórico completo ao
 * celular na conexão). Não duplica (índice único `{ companyId, canalMessageId }`), não cria leads, não aciona o Agente
 * Atendente, não soma não lidas nem gera notificações; grupos, status e canais ficam de fora. Mídia entra como
 * referência e é baixada da Evolution quando alguém abre.
 *
 * Sem worker (Vercel): roda por fatias de ~40 s com trava temporária renovada a cada página. A primeira fatia roda
 * depois da resposta; as seguintes, pelo tick do agendador (`resumeHistorySyncs`, a cada minuto, mesmo motor no Docker e
 * na Vercel). O progresso sai no canal da empresa (`whatsapp-web-instance-updated`, tipo `sincronizacao`).
 */

const SLICE_MS = 40_000
const LEASE_MS = 90_000
const PAGE_SIZE = 50
/** Teto de páginas por conversa (segurança contra conversas gigantes): 50 × 40 = 2.000 mensagens. */
const MAX_PAGES_PER_CHAT = 40

const ACTIVE = HISTORY_SYNC_ACTIVE_STATUSES

export function toHistorySyncDto(job: IWhatsAppWebHistorySync): WhatsAppWebHistorySyncDto {
    return {
        id: String(job._id),
        status: job.status,
        totalConversas: job.chats.length,
        conversaAtual: Math.min(job.cursor?.chat ?? 0, job.chats.length),
        conversas: job.conversas,
        mensagens: job.mensagens,
        erro: job.erro,
        iniciadaEm: new Date(job.createdAt).toISOString(),
        concluidaEm: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
    }
}

async function latestJob(companyId: Types.ObjectId, instanceId: Types.ObjectId): Promise<IWhatsAppWebHistorySync | null> {
    return (await WhatsAppWebHistorySync.findOne({ companyId, instanceId }).sort({ createdAt: -1 }).lean()) as IWhatsAppWebHistorySync | null
}

export async function getHistorySync(ctx: CompanyContext, instanceId: string): Promise<WhatsAppWebHistorySyncDto | null> {
    if (!ctx.can("settings.whatsapp.view")) throw new DomainError(403, "Você não tem permissão para ver o WhatsApp da empresa")
    const instance = await loadInstance(ctx.companyId, instanceId)
    const job = await latestJob(instance.companyId, instance._id)
    return job ? toHistorySyncDto(job) : null
}

/** Inicia (ou devolve a que já está em andamento). A instância precisa estar ativa e conectada. */
export async function startHistorySync(ctx: CompanyContext, instanceId: string): Promise<WhatsAppWebHistorySyncDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para sincronizar o histórico")
    const instance = await loadInstance(ctx.companyId, instanceId)
    if (instance.ativo === false) throw new DomainError(409, "Ative a instância para sincronizar o histórico.", "WHATSAPP_NUMBER_INACTIVE")
    if (connectionStateOf(instance.state) !== "connected") throw new DomainError(409, WHATSAPP_WEB_DISCONNECTED_MESSAGE, WHATSAPP_WEB_DISCONNECTED)
    await dbConnect()
    const findRunning = async () => (await WhatsAppWebHistorySync.findOne({ companyId: instance.companyId, instanceId: instance._id, status: { $in: ACTIVE } }).lean()) as IWhatsAppWebHistorySync | null
    const running = await findRunning()
    if (running) return toHistorySyncDto(running)
    let job: IWhatsAppWebHistorySync
    try {
        job = (await WhatsAppWebHistorySync.create({ companyId: instance.companyId, instanceId: instance._id, status: "pendente", startedBy: Types.ObjectId.isValid(ctx.auth.userId) ? new Types.ObjectId(ctx.auth.userId) : null })).toObject() as IWhatsAppWebHistorySync
    } catch (error) {
        // Índice único parcial (uma ativa por instância): outro pedido simultâneo criou a tarefa primeiro — devolve a dele.
        if ((error as { code?: number }).code !== 11000) throw error
        const other = await findRunning()
        if (!other) throw error
        return toHistorySyncDto(other)
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: WHATSAPP_WEB_AUDIT_ENTITY, entidadeId: instanceId, acao: "EXECUTAR", depois: { acao: "sincronizar historico" } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ instanceId, jobId: String(job._id) }, "[whatsapp-web] Sincronização do histórico iniciada")
    await publishInstance(ctx.companyId, instanceId, "sincronizacao")
    runAfterResponse("whatsapp-web-history", () => runHistorySlice(job._id))
    return toHistorySyncDto(job)
}

/** Pega a tarefa (pendente ou com a trava vencida) para esta fatia. */
async function claim(jobId: Types.ObjectId, now: Date): Promise<IWhatsAppWebHistorySync | null> {
    return (await WhatsAppWebHistorySync.findOneAndUpdate(
        { _id: jobId, status: { $in: ACTIVE }, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] },
        { $set: { status: "executando", leaseUntil: new Date(now.getTime() + LEASE_MS) } },
        { returnDocument: "after" },
    ).lean()) as IWhatsAppWebHistorySync | null
}

async function renew(job: IWhatsAppWebHistorySync, $set: Record<string, unknown> = {}): Promise<boolean> {
    const updated = await WhatsAppWebHistorySync.updateOne({ _id: job._id, status: "executando" }, { $set: { ...$set, leaseUntil: new Date(Date.now() + LEASE_MS) } })
    return updated.modifiedCount > 0 || updated.matchedCount > 0
}

/** Grava uma mensagem do histórico (sem lead, agente, não lidas nem notificação). `true` = nova. */
export async function importHistoryMessage(instance: IWhatsAppWebInstance, raw: Parameters<typeof parseEvolutionMessage>[0]): Promise<{ nova: boolean; conversationId: string | null }> {
    const parsed = parseEvolutionMessage(raw)
    const inbound = normalizeWebInbound(parsed)
    if (!inbound || inbound.reaction) return { nova: false, conversationId: null }
    if (await Message.exists({ companyId: instance.companyId, canalMessageId: parsed.id })) return { nova: false, conversationId: null }
    const celular = canonicalizeChannelNumber(jidNumber(parsed.chatJid))
    const { conversation } = await routeInboundInCompany({ companyId: instance.companyId, celular, displayName: parsed.fromMe ? null : parsed.pushName, phoneNumberId: `web:${String(instance._id)}`, whatsappNumberId: instance._id })
    const at = inbound.receivedAt
    let message: IMessage
    try {
        message = (
            await Message.create({
                companyId: instance.companyId,
                conversationId: conversation._id,
                direcao: parsed.fromMe ? "saida" : "entrada",
                autor: parsed.fromMe ? "usuario" : "cliente",
                userId: null,
                ...(parsed.fromMe ? { enviadaPeloCelular: true } : {}),
                tipo: inbound.tipo,
                conteudo: inbound.conteudo,
                status: parsed.fromMe ? "enviada" : "recebida",
                canalMessageId: parsed.id,
                enviadaEm: at,
                ...(parsed.fromMe ? {} : { recebidaEm: at }),
                whatsappNumberId: instance._id,
            })
        ).toObject() as IMessage
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return { nova: false, conversationId: null }
        throw error
    }
    // Só a mensagem mais nova vira a prévia da conversa (o histórico chega fora de ordem).
    await Conversation.updateOne(
        { _id: conversation._id, $or: [{ ultimaMensagemEm: null }, { ultimaMensagemEm: { $lt: at } }] },
        { $set: { ultimaMensagemEm: at, ultimaMensagemPrevia: messagePreviewText(message.tipo, message.conteudo).slice(0, 140), ultimaMensagemTipo: previewKind(message.tipo, message.conteudo) } },
    )
    if (parsed.fromMe) await Conversation.updateOne({ _id: conversation._id }, { $max: { ultimoOutboundEm: at } })
    else await Conversation.updateOne({ _id: conversation._id }, { $max: { ultimaInteracaoClienteEm: at } })
    return { nova: true, conversationId: String(conversation._id) }
}

async function listChats(instance: IWhatsAppWebInstance): Promise<string[]> {
    const chats = await evolution.findChats(instance.evolutionName)
    const jids = new Set<string>()
    for (const chat of chats) {
        // Grupos, status e canais nunca entram; `@lid` sem número real também não.
        const jid = chatJidOf({ remoteJid: chat.remoteJid })
        if (isConversationJid(jid) || chat.remoteJid.endsWith("@lid")) jids.add(chat.remoteJid)
    }
    return [...jids]
}

/** Uma fatia da sincronização (até ~40 s). Nunca lança: falha definitiva vira `falhou`. */
export async function runHistorySlice(jobId: Types.ObjectId, now = new Date()): Promise<"concluida" | "parcial" | "ocupada" | "falhou"> {
    await dbConnect()
    let job = await claim(jobId, now)
    if (!job) return "ocupada"
    const companyId = String(job.companyId)
    const log = loggerFor({ companyId })
    const deadline = Date.now() + SLICE_MS
    const instance = (await WhatsAppWebInstance.findOne({ _id: job.instanceId, companyId: job.companyId, removidaEm: null }).lean()) as IWhatsAppWebInstance | null
    const fail = async (erro: string) => {
        await WhatsAppWebHistorySync.updateOne({ _id: job!._id }, { $set: { status: "falhou", erro, leaseUntil: null, finishedAt: new Date() } })
        await publishInstance(companyId, String(job!.instanceId), "sincronizacao")
        return "falhou" as const
    }
    if (!instance || instance.ativo === false || connectionStateOf(instance.state) !== "connected") return fail("A instância foi desconectada, desativada ou excluída durante a sincronização.")
    const touched = new Set<string>()
    try {
        if (job.chats.length === 0 && job.cursor.chat === 0) {
            const chats = await listChats(instance)
            await renew(job, { chats })
            job = { ...job, chats }
        }
        let { chat, page } = job.cursor
        while (chat < job.chats.length && Date.now() < deadline) {
            const remoteJid = job.chats[chat]!
            const result = await evolution.findMessages(instance.evolutionName, { remoteJid, page, pageSize: PAGE_SIZE })
            let novas = 0
            for (const raw of result.records) {
                const imported = await importHistoryMessage(instance, raw)
                if (imported.nova) {
                    novas += 1
                    if (imported.conversationId) touched.add(imported.conversationId)
                }
            }
            const last = result.records.length < PAGE_SIZE || page >= (result.pages || page) || page >= MAX_PAGES_PER_CHAT
            if (last) {
                chat += 1
                page = 1
            } else page += 1
            const $inc = { mensagens: novas }
            await WhatsAppWebHistorySync.updateOne({ _id: job._id }, { $inc, $set: { cursor: { chat, page }, leaseUntil: new Date(Date.now() + LEASE_MS) } })
            await publishInstance(companyId, String(instance._id), "sincronizacao")
        }
        if (touched.size) await WhatsAppWebHistorySync.updateOne({ _id: job._id }, { $inc: { conversas: touched.size } })
        if (chat >= job.chats.length) {
            await WhatsAppWebHistorySync.updateOne({ _id: job._id }, { $set: { status: "concluida", leaseUntil: null, finishedAt: new Date() } })
            log.info({ instanceId: String(instance._id), jobId: String(job._id) }, "[whatsapp-web] Histórico sincronizado")
            await publishInstance(companyId, String(instance._id), "sincronizacao")
            return "concluida"
        }
        // Fatia acabou no meio: libera a trava para o tick do agendador continuar.
        await WhatsAppWebHistorySync.updateOne({ _id: job._id }, { $set: { leaseUntil: null } })
        return "parcial"
    } catch (error) {
        if (touched.size) await WhatsAppWebHistorySync.updateOne({ _id: job._id }, { $inc: { conversas: touched.size } })
        log.warn({ err: error instanceof Error ? error.message : String(error), code: error instanceof EvolutionError ? error.code : undefined, jobId: String(job._id) }, "[whatsapp-web] Fatia da sincronização falhou")
        // Servidor fora do ar: a próxima rodada do agendador tenta de novo (trava liberada).
        if (error instanceof EvolutionError && (error.code === "UNREACHABLE" || error.code === "TIMEOUT" || error.code === "UPSTREAM")) {
            await WhatsAppWebHistorySync.updateOne({ _id: job._id }, { $set: { leaseUntil: null } })
            return "parcial"
        }
        return fail("O WhatsApp Web não está disponível no momento. Tente sincronizar de novo mais tarde.")
    }
}

/** Tick do agendador: retoma as sincronizações paradas (trava vencida ou liberada). */
export async function resumeHistorySyncs(now = new Date()): Promise<string> {
    await dbConnect()
    const jobs = (await WhatsAppWebHistorySync.find({ status: { $in: ACTIVE }, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] }).sort({ updatedAt: 1 }).limit(3).select({ _id: 1 }).lean()) as Array<{ _id: Types.ObjectId }>
    if (!jobs.length) return "Nenhuma sincronização pendente"
    const outcomes = await Promise.all(jobs.map((job) => runHistorySlice(job._id, now)))
    return `${outcomes.length} sincronização(ões): ${outcomes.join(", ")}`
}

