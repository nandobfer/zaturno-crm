import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { conversationMediaPrefix, isConversationMediaKey, safeFileName } from "@/lib/storage/keys"
import { getFileUrl, getUploadUrl, uploadFile } from "@/lib/storage/s3"
import { loggerFor } from "@/lib/logger"
import { integrationDebug } from "@/lib/integrations/debug"
import type { MediaStatus } from "@/lib/db/models/Message"
import { Conversation } from "@/lib/db/models/Conversation"
import { loadNumber } from "@/features/whatsapp/numbers/credentials"
import { downloadMetaMedia } from "@/features/whatsapp/meta/media-download"
import { findWebInstanceDoc } from "@/features/whatsapp/numbers/directory"
import { downloadWebMedia } from "@/features/whatsapp/evolution/media-download"
import { publishToConversation } from "./conversation-events"
import type { MediaUploadUrlInput } from "../schemas"
import { validateMediaFile } from "../utils/media-rules"
import { findScopedConversation } from "./conversation-access"

/**
 * Arquivos da conversa no storage do CRM. Enviados: o navegador sobe direto ao S3 por
 * PUT pré-assinado. Recebidos: baixados da Meta (`downloadInboundMedia`). Chaves sempre sob
 * `companies/{companyId}/conversations/{conversationId}/`.
 */

const storageNotConfigured = () =>
    new DomainError(409, "O storage de arquivos não está configurado. Peça a um administrador para configurá-lo em Administração › Integrações.", "STORAGE_NOT_CONFIGURED")

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "application/pdf": "pdf" }
const defaultFileName = (mediaType: string, mime?: string) => `${mediaType}.${EXTENSIONS[mime?.split(";")[0] ?? ""] ?? "bin"}`

/**
 * Obtém o arquivo de uma mensagem recebida (ou enviada pelo celular, ZC-51) da Meta (`GET /{media-id}` + download com o token do
 * número da conversa, o que recebeu) e o grava no storage do CRM. Pode repetir: a chave é determinística e o arquivo
 * é regravado. Nunca lança: o status do arquivo (`disponivel` | `expirada` | `falha`) fica na
 * mensagem e a falha vai para o debug da integração Meta.
 */
/** Arquivo que vem do canal (Meta ou Evolution) e não do CRM: recebido ou enviado pelo celular (ZC-51). */
const mediaFromChannel = (message: Pick<IMessage, "direcao" | "enviadaPeloCelular">) => message.direcao === "entrada" || message.enviadaPeloCelular === true

export async function downloadInboundMedia(message: IMessage, requestedBy?: string): Promise<IMessage> {
    void requestedBy
    const media = message.conteudo?.midia
    if (!mediaFromChannel(message) || !media || !media.referenceHandle) return message
    const log = loggerFor({ companyId: String(message.companyId) })
    const mimeType = media.mimeType ?? "application/octet-stream"
    const key = `${conversationMediaPrefix(String(message.companyId), String(message.conversationId))}in-${String(message._id)}-${safeFileName(media.fileName ?? defaultFileName(media.mediaType, mimeType))}`
    try {
        const conversation = await Conversation.findOne({ _id: message.conversationId, companyId: message.companyId }).select({ whatsappNumberId: 1 }).lean()
        const numberId = conversation?.whatsappNumberId ? String(conversation.whatsappNumberId) : null
        const number = await loadNumber(String(message.companyId), numberId)
        // ZC-47: conversa de uma instância de WhatsApp Web — o arquivo vem da Evolution.
        const instance = number ? null : await findWebInstanceDoc(String(message.companyId), numberId, { includeRemoved: true })
        if (!number && !instance) return setMediaStatus(message, { "conteudo.midia.status": "falha" satisfies MediaStatus })
        const file = number ? await downloadMetaMedia(number, media.referenceHandle) : await downloadWebMedia(instance!, media.referenceHandle)
        if (!file.ok) {
            log.warn({ messageId: String(message._id), gone: file.gone }, "[conversations] Falha ao obter mídia recebida")
            integrationDebug("meta").warn(`Mídia recebida indisponível (mensagem ${String(message._id)}): ${file.reason}`)
            return setMediaStatus(message, { "conteudo.midia.status": (file.gone ? "expirada" : "falha") satisfies MediaStatus })
        }
        await uploadFile(key, file.data, file.mimeType)
        log.info({ messageId: String(message._id), fileSize: file.fileSize }, "[conversations] Mídia recebida gravada no storage")
        return setMediaStatus(message, {
            "conteudo.midia.status": "disponivel" satisfies MediaStatus,
            "conteudo.midia.storageKey": key,
            "conteudo.midia.fileSize": file.fileSize,
            ...(file.sha256 ? { "conteudo.midia.sha256": file.sha256 } : {}),
            ...(media.mimeType ? {} : { "conteudo.midia.mimeType": file.mimeType }),
        })
    } catch (error) {
        log.warn({ err: error, messageId: String(message._id) }, "[conversations] Falha ao gravar mídia recebida")
        integrationDebug("meta").error(`Mídia recebida não gravada (mensagem ${String(message._id)})`, error)
        return setMediaStatus(message, { "conteudo.midia.status": "falha" satisfies MediaStatus })
    }
}

async function setMediaStatus(message: IMessage, $set: Record<string, unknown>): Promise<IMessage> {
    const updated = (await Message.findOneAndUpdate({ _id: message._id, companyId: message.companyId }, { $set }, { returnDocument: "after" }).lean()) as IMessage | null
    const result = updated ?? message
    await publishToConversation({ _id: result.conversationId, companyId: result.companyId }, "message-updated", { messageId: String(result._id), midia: result.conteudo?.midia?.status ?? null })
    return result
}

async function findScopedMessage(ctx: CompanyContext, conversationId: string, messageId: string) {
    const conversation = await findScopedConversation(ctx, conversationId)
    if (!Types.ObjectId.isValid(messageId)) throw new DomainError(404, "Mensagem não encontrada")
    const message = (await Message.findOne({ _id: messageId, companyId: ctx.companyId, conversationId: conversation._id }).lean()) as IMessage | null
    if (!message) throw new DomainError(404, "Mensagem não encontrada")
    return { conversation, message }
}

/**
 * URL assinada do arquivo de uma mensagem (empresa → escopo da conversa). Mídia recebida ainda
 * não baixada é obtida na hora. Indisponível (expirada na Meta) → 404 `MEDIA_UNAVAILABLE`.
 */
export async function resolveMessageMediaUrl(ctx: CompanyContext, conversationId: string, messageId: string, download = false): Promise<string> {
    await dbConnect()
    let { message } = await findScopedMessage(ctx, conversationId, messageId)
    const media = message.conteudo?.midia
    if (!media) throw new DomainError(404, "Mensagem sem arquivo", "MEDIA_UNAVAILABLE")
    if (mediaFromChannel(message) && media.status !== "disponivel" && media.status !== "expirada") {
        message = await downloadInboundMedia(message, ctx.auth.user.nome ?? ctx.auth.userId)
    }
    const current = message.conteudo?.midia
    if (!current?.storageKey || current.status === "expirada" || (mediaFromChannel(message) && current.status !== "disponivel")) {
        throw new DomainError(404, current?.status === "expirada" ? "Esta mídia não está mais disponível no WhatsApp." : "Não foi possível obter a mídia. Tente novamente.", "MEDIA_UNAVAILABLE", { status: current?.status ?? null })
    }
    try {
        return await getFileUrl(current.storageKey, download ? { downloadName: current.fileName ?? defaultFileName(current.mediaType, current.mimeType) } : {})
    } catch {
        throw storageNotConfigured()
    }
}

/** URL de PUT para o navegador subir o anexo direto ao storage (sem o limite de corpo da Vercel). */
export async function createMessageUploadUrl(ctx: CompanyContext, conversationId: string, input: MediaUploadUrlInput): Promise<{ uploadUrl: string; storageKey: string; mimeType: string; mediaType: string }> {
    await dbConnect()
    const conversation = await findScopedConversation(ctx, conversationId)
    const check = validateMediaFile({ mimeType: input.mimeType, fileName: input.fileName, size: input.fileSize }, input.mediaType)
    if (!check.ok) throw new DomainError(422, check.message, "MEDIA_NOT_ALLOWED")
    const storageKey = `${conversationMediaPrefix(ctx.companyId, String(conversation._id))}${randomUUID()}-${safeFileName(input.fileName)}`
    try {
        return { uploadUrl: await getUploadUrl(storageKey, check.mimeType, undefined, "browser", input.fileSize), storageKey, mimeType: check.mimeType, mediaType: check.mediaType }
    } catch {
        throw storageNotConfigured()
    }
}

/** URL de GET do arquivo enviado (URL assinada do storage), usada na instrução de envio. */
export async function outboundMediaUrl(companyId: string, conversationId: string, storageKey: string): Promise<string> {
    if (!isConversationMediaKey(storageKey, companyId, conversationId)) throw new DomainError(404, "Arquivo não encontrado", "MEDIA_NOT_FOUND")
    try {
        return await getFileUrl(storageKey)
    } catch {
        throw storageNotConfigured()
    }
}
