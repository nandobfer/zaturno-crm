import type { Types } from "mongoose"
import { Message, type IMessage, type MessageContent } from "@/lib/db/models/Message"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { MessageDto, QuotedMessageDto } from "../types"
import { messagePreviewText } from "../utils/message-text"
import { showSenderProfile } from "../utils/sender-profile"
import type { ServicePerfilNoBalao } from "@/lib/integrations/catalog"
import { getPerfilNoBalao } from "./service-settings"

/**
 * Mensagens → DTO do balão. Resolve o nome dos autores (mensagem e reações, pelo `userId`
 * gravado) e a mensagem citada (`conteudo.citacao.canalMessageId`, só da MESMA conversa e
 * empresa). Uma consulta para as citadas e uma para os nomes, por página.
 */

type Names = Map<string, string>

function quotedDto(message: IMessage, names: Names): QuotedMessageDto {
    return {
        id: String(message._id),
        direcao: message.direcao,
        // Mensagem do Agente Vendedor: "Agente · {nome}" (o balão mostra o ícone próprio).
        autorNome: message.autor === "agente" ? `Agente · ${message.agente?.nome ?? "Vendedor"}` : message.userId ? (names.get(String(message.userId)) ?? null) : null,
        tipo: message.tipo,
        mediaType: message.conteudo?.midia?.mediaType ?? null,
        previa: messagePreviewText(message.tipo, message.conteudo).slice(0, 200),
    }
}

/** Conteúdo do balão: a transcrição vai sem o motivo técnico da falha e a origem (ZC-93), só com tipo e título. */
function contentDto(message: IMessage): MessageContent {
    const stored = message.conteudo ?? {}
    const { headline, sourceType } = stored.origemAnuncio ?? {}
    // Mensagem antiga ainda pode ter o id do clique e os links gravados: nunca saem do servidor.
    const content = stored.origemAnuncio ? { ...stored, origemAnuncio: { ...(headline ? { headline } : {}), ...(sourceType ? { sourceType } : {}) } } : stored
    const transcricao = content.midia?.transcricao
    if (!transcricao || !content.midia) return content
    return { ...content, midia: { ...content.midia, transcricao: { status: transcricao.status, texto: transcricao.texto ?? null, tentativas: transcricao.tentativas, origem: transcricao.origem } } }
}

export function toMessageDto(message: IMessage, names: Names = new Map(), quoted: Map<string, IMessage> = new Map(), perfilNoBalao: ServicePerfilNoBalao = "outros"): MessageDto {
    const citacao = message.conteudo?.citacao?.canalMessageId
    const original = citacao ? quoted.get(citacao) : undefined
    return {
        kind: "message",
        id: String(message._id),
        direcao: message.direcao,
        autor: message.autor,
        autorNome: message.userId ? (names.get(String(message.userId)) ?? null) : null,
        autorPerfil: showSenderProfile(perfilNoBalao, message) ? (message.autorPerfil ?? null) : null,
        ...(message.enviadaPeloCelular ? { enviadaPeloCelular: true } : {}),
        tipo: message.tipo,
        conteudo: contentDto(message),
        status: message.status,
        erro: message.erro ?? null,
        botaoRespondidoId: message.botaoRespondidoId ?? null,
        canalMessageId: message.canalMessageId ?? null,
        reacoes: (message.reacoes ?? []).map((reaction) => ({
            autor: reaction.autor,
            userId: reaction.userId ? String(reaction.userId) : null,
            autorNome: reaction.userId ? (names.get(String(reaction.userId)) ?? null) : null,
            emoji: reaction.emoji,
        })),
        citada: original ? quotedDto(original, names) : null,
        em: new Date(message.enviadaEm).toISOString(),
    }
}

export async function buildMessageDtos(companyId: string | Types.ObjectId, conversationId: Types.ObjectId, messages: IMessage[]): Promise<MessageDto[]> {
    const quotedIds = [...new Set(messages.map((m) => m.conteudo?.citacao?.canalMessageId).filter((id): id is string => Boolean(id)))]
    const quoted = new Map<string, IMessage>()
    for (const message of messages) if (message.canalMessageId && quotedIds.includes(message.canalMessageId)) quoted.set(message.canalMessageId, message)
    const missing = quotedIds.filter((id) => !quoted.has(id))
    if (missing.length) {
        const found = (await Message.find({ companyId, conversationId, canalMessageId: { $in: missing } }).lean()) as IMessage[]
        for (const message of found) if (message.canalMessageId) quoted.set(message.canalMessageId, message)
    }
    const userIds = [
        ...messages.map((m) => m.userId),
        ...messages.flatMap((m) => (m.reacoes ?? []).map((r) => r.userId)),
        ...[...quoted.values()].map((m) => m.userId),
    ]
    const names = await userDisplayNames(userIds)
    // A preferência só importa para mensagem com perfil enviada pelo próprio responsável.
    const perfilNoBalao = messages.some((m) => m.autor === "usuario" && m.autorPerfil && !m.porOutro) ? await getPerfilNoBalao() : "outros"
    return messages.map((message) => toMessageDto(message, names, quoted, perfilNoBalao))
}

export async function buildMessageDto(companyId: string | Types.ObjectId, conversationId: Types.ObjectId, message: IMessage): Promise<MessageDto> {
    return (await buildMessageDtos(companyId, conversationId, [message]))[0]!
}
