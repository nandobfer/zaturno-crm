import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { conversationMediaPrefix, isConversationMediaKey, safeFileName } from "@/lib/storage/keys"
import { getFileUrl, getUploadUrl } from "@/lib/storage/s3"
import type { MediaUploadUrlInput } from "../schemas"
import { validateMediaFile } from "../utils/media-rules"
import { findScopedConversation } from "./conversation-access"

/**
 * Arquivos da conversa no storage do CRM (EVO-07). Enviados: o navegador sobe direto ao S3 por
 * PUT pré-assinado. Recebidos: obtenção pelo canal WhatsApp em desenvolvimento. Chaves sempre sob
 * `companies/{companyId}/conversations/{conversationId}/`.
 */

const storageNotConfigured = () =>
    new DomainError(409, "O storage de arquivos não está configurado. Peça a um administrador para configurá-lo em Administração › Integrações.", "STORAGE_NOT_CONFIGURED")

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "application/pdf": "pdf" }
const defaultFileName = (mediaType: string, mime?: string) => `${mediaType}.${EXTENSIONS[mime?.split(";")[0] ?? ""] ?? "bin"}`

/**
 * Obtém o arquivo de uma mensagem recebida para o storage do CRM. O recebimento pelo WhatsApp está
 * em desenvolvimento: por ora devolve a mensagem sem alterações. Nunca lança.
 * TODO: baixar a mídia do canal WhatsApp quando o recebimento for reconstruído no produto.
 */
export async function downloadInboundMedia(message: IMessage, requestedBy?: string): Promise<IMessage> {
    void requestedBy
    return message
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
    if (message.direcao === "entrada" && media.status !== "disponivel" && media.status !== "expirada") {
        message = await downloadInboundMedia(message, ctx.auth.user.nome ?? ctx.auth.userId)
    }
    const current = message.conteudo?.midia
    if (!current?.storageKey || current.status === "expirada" || (message.direcao === "entrada" && current.status !== "disponivel")) {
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
