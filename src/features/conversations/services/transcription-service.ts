import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage, type MessageTranscription } from "@/lib/db/models/Message"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { getFileBuffer } from "@/lib/storage/s3"
import { transcribeAi } from "@/lib/ai/transcribe"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import { TRANSCRIPTION_LANGUAGE } from "@/features/ai/constants"
import type { TranscriptionFeatureSettings } from "@/features/ai/schemas"
import { normalizeSearch } from "@/features/clients/utils/search"
import { messagePreviewText } from "../utils/message-text"
import { isStaleProcessing, isTranscribableAudio, TRANSCRIPTION_STALE_MS } from "../utils/transcription"
import { findScopedConversation } from "./conversation-access"
import { publishConversationUpdated, publishToConversation } from "./conversation-events"
import { downloadInboundMedia } from "./message-media-service"

/**
 * Transcrição dos áudios recebidos (GO-DEV-768). Sem fila nem worker: roda em `runAfterResponse`
 * logo depois do download do arquivo (igual na Vercel e no Docker). A transcrição é gravada na
 * própria mensagem (`conteudo.midia.transcricao`) e avisada pelo `message-updated` da conversa.
 * Uma falha ganha UMA nova tentativa; depois disso fica `falha` (o balão oferece "Tentar de novo").
 */

const ATTEMPTS = 2
export const TRANSCRIPTION_AUDIT_ENTITY = "TranscricaoAudio"

/** Configuração da transcrição e se ela pode rodar agora (ligada, provedor configurado, modelo). */
export async function loadTranscription(): Promise<{ available: boolean; settings: TranscriptionFeatureSettings }> {
    const { settings } = await loadAiFeature("transcription")
    const availability = await availabilityOf("transcription", settings)
    return { available: availability.available, settings }
}

let transcriptionAvailability: () => Promise<{ available: boolean; settings: TranscriptionFeatureSettings }> = loadTranscription
/** Testes: troca a leitura da configuração. */
export function setTranscriptionLoader(fn: typeof transcriptionAvailability | null) {
    transcriptionAvailability = fn ?? loadTranscription
}

/** Transcrição inicial de um áudio recebido, gravada junto com a mensagem quando a transcrição está disponível. */
export async function initialTranscription(): Promise<MessageTranscription | null> {
    const { available } = await transcriptionAvailability().catch(() => ({ available: false }))
    return available ? { status: "pendente", tentativas: 0, origem: "automatica" } : null
}

async function save(message: IMessage, transcricao: MessageTranscription, extra: Record<string, unknown> = {}): Promise<IMessage> {
    const updated = (await Message.findOneAndUpdate({ _id: message._id, companyId: message.companyId }, { $set: { "conteudo.midia.transcricao": transcricao, ...extra } }, { returnDocument: "after" }).lean()) as IMessage | null
    await publishToConversation({ _id: message.conversationId, companyId: message.companyId }, "message-updated", { messageId: String(message._id), transcricao: transcricao.status })
    return updated ?? message
}

/** Prévia da lista: a transcrição entra só se este áudio ainda for a última mensagem da conversa. */
async function refreshConversationPreview(message: IMessage): Promise<void> {
    const previa = messagePreviewText(message.tipo, message.conteudo).slice(0, 140)
    const result = await Conversation.updateOne({ _id: message.conversationId, companyId: message.companyId, ultimaMensagemEm: message.enviadaEm }, { $set: { ultimaMensagemPrevia: previa } })
    if (result.modifiedCount) {
        const conversation = (await Conversation.findById(message.conversationId).lean()) as IConversation | null
        if (conversation) await publishConversationUpdated(conversation)
    }
}

/**
 * Transcreve um áudio recebido. Seguro de repetir: só uma execução por vez "pega" a mensagem
 * (pendente, falha, sem transcrição ou presa em processamento). Nunca lança.
 */
export async function transcribeInboundAudio(input: IMessage, options: { origem?: MessageTranscription["origem"] } = {}): Promise<IMessage> {
    if (!isTranscribableAudio(input)) return input
    const companyId = String(input.companyId)
    const log = loggerFor({ companyId })
    const origem = options.origem ?? input.conteudo?.midia?.transcricao?.origem ?? "automatica"
    try {
        await dbConnect()
        const { available, settings } = await transcriptionAvailability()
        if (!available || !settings.provider || !settings.model) {
            // Ficou indisponível depois da chegada do áudio: o balão não fica "Transcrevendo…" para sempre.
            if (input.conteudo?.midia?.transcricao && input.conteudo.midia.transcricao.status !== "pronta") return save(input, { status: "falha", tentativas: 0, origem, erro: "Transcrição indisponível" })
            return input
        }

        const now = new Date()
        const staleBefore = new Date(now.getTime() - TRANSCRIPTION_STALE_MS)
        const claimed = (await Message.findOneAndUpdate(
            {
                _id: input._id,
                companyId: input.companyId,
                $or: [
                    { "conteudo.midia.transcricao": { $exists: false } },
                    { "conteudo.midia.transcricao": null },
                    { "conteudo.midia.transcricao.status": { $in: ["pendente", "falha"] } },
                    { "conteudo.midia.transcricao.status": "processando", "conteudo.midia.transcricao.iniciadaEm": { $lt: staleBefore } },
                ],
            },
            { $set: { "conteudo.midia.transcricao": { status: "processando", tentativas: 0, origem, iniciadaEm: now } satisfies MessageTranscription } },
            { returnDocument: "after" },
        ).lean()) as IMessage | null
        if (!claimed) return ((await Message.findOne({ _id: input._id, companyId: input.companyId }).lean()) as IMessage | null) ?? input
        await publishToConversation({ _id: claimed.conversationId, companyId: claimed.companyId }, "message-updated", { messageId: String(claimed._id), transcricao: "processando" })

        let message = claimed
        if (message.conteudo?.midia?.status !== "disponivel" || !message.conteudo.midia.storageKey) message = await downloadInboundMedia(message)
        const key = message.conteudo?.midia?.storageKey
        if (message.conteudo?.midia?.status !== "disponivel" || !key) return save(message, { status: "falha", tentativas: 0, origem, erro: "Arquivo do áudio indisponível" })

        let audio: Uint8Array
        try {
            audio = new Uint8Array(await getFileBuffer(key))
        } catch {
            return save(message, { status: "falha", tentativas: 0, origem, erro: "Não foi possível ler o áudio no storage" })
        }

        let erro = ""
        for (let tentativa = 1; tentativa <= ATTEMPTS; tentativa += 1) {
            const fallback = settings.fallback?.provider && settings.fallback.model ? { provider: settings.fallback.provider, model: settings.fallback.model, mode: settings.fallback.modo } : null
            const result = await transcribeAi({ provider: settings.provider, model: settings.model, mode: settings.modo, fallback, mimeType: message.conteudo?.midia?.mimeType ?? null, audio, language: TRANSCRIPTION_LANGUAGE, timeoutMs: settings.timeoutSeconds * 1000, usage: { feature: "transcription", companyId } })
            if (result.ok && result.text) {
                const transcricao: MessageTranscription = { status: "pronta", texto: result.text, tentativas: tentativa, origem, em: new Date() }
                const saved = await save(message, transcricao, { transcricaoBusca: normalizeSearch(result.text) })
                log.info({ messageId: String(message._id), tentativas: tentativa, origem }, "[conversations] Áudio transcrito")
                await refreshConversationPreview(saved)
                return saved
            }
            erro = result.ok ? "Nenhuma fala reconhecida no áudio" : result.error
        }
        log.warn({ messageId: String(message._id), erro }, "[conversations] Não foi possível transcrever o áudio")
        return save(message, { status: "falha", tentativas: ATTEMPTS, origem, erro })
    } catch (error) {
        log.error({ err: error, messageId: String(input._id) }, "[conversations] Falha inesperada na transcrição")
        const current = ((await Message.findOne({ _id: input._id, companyId: input.companyId }).lean().catch(() => null)) as IMessage | null) ?? input
        if (current.conteudo?.midia?.transcricao?.status === "processando") return save(current, { status: "falha", tentativas: 0, origem, erro: "Falha inesperada" }).catch(() => current)
        return current
    }
}

/**
 * "Transcrever" (áudio antigo) e "Tentar de novo" (falha) no balão: qualquer pessoa que veja a
 * conversa (empresa → escopo). Responde na hora com "Transcrevendo…"; o texto chega pelo tempo real.
 */
export async function requestMessageTranscription(ctx: CompanyContext, conversationId: string, messageId: string): Promise<{ status: MessageTranscription["status"] }> {
    await dbConnect()
    const conversation = await findScopedConversation(ctx, conversationId)
    if (!Types.ObjectId.isValid(messageId)) throw new DomainError(404, "Mensagem não encontrada")
    const message = (await Message.findOne({ _id: messageId, companyId: ctx.companyId, conversationId: conversation._id }).lean()) as IMessage | null
    if (!message) throw new DomainError(404, "Mensagem não encontrada")
    if (!isTranscribableAudio(message)) throw new DomainError(422, "Só os áudios recebidos dos clientes podem ser transcritos.", "NOT_TRANSCRIBABLE")
    const current = message.conteudo?.midia?.transcricao
    if (current?.status === "pronta") return { status: "pronta" }
    if (current && (current.status === "pendente" || current.status === "processando") && !isStaleProcessing(current)) return { status: current.status }

    const { available } = await transcriptionAvailability()
    if (!available) throw new DomainError(409, "A transcrição de áudio não está configurada. Peça a um administrador para configurá-la em Administração › Integrações › Inteligência artificial.", "TRANSCRIPTION_UNAVAILABLE")

    const pending = await save(message, { status: "pendente", tentativas: 0, origem: "manual" })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: TRANSCRIPTION_AUDIT_ENTITY,
        entidadeId: String(message._id),
        acao: "EXECUTAR",
        antes: { status: current?.status ?? null },
        depois: { status: "pendente", conversationId: String(conversation._id) },
    })
    runAfterResponse("message-transcription", () => transcribeInboundAudio(pending, { origem: "manual" }))
    return { status: "pendente" }
}
