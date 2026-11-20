import type { MessageContent, MessageType } from "@/lib/db/models/Message"

/** Rótulos no padrão do WhatsApp para cada tipo de arquivo. */
export const MEDIA_LABELS: Record<string, string> = {
    image: "Foto",
    audio: "Áudio",
    video: "Vídeo",
    document: "Documento",
    sticker: "Figurinha",
}

/** `m:ss` de uma duração em segundos. */
export function formatDuration(seconds: number | null | undefined): string {
    const total = Math.max(0, Math.round(seconds ?? 0))
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

function mediaPreview(content: MessageContent): string {
    const media = content.midia
    if (!media) return "Mídia"
    if (media.caption) return media.caption
    // Áudio transcrito: o começo do que o cliente falou (o ícone do microfone vem da lista).
    if (media.mediaType === "audio" && media.transcricao?.status === "pronta" && media.transcricao.texto?.trim()) return media.transcricao.texto.trim()
    if (media.mediaType === "document") return media.fileName || "Documento"
    if (media.mediaType === "audio" && media.voz) return `Mensagem de voz${media.duracaoSegundos ? ` (${formatDuration(media.duracaoSegundos)})` : ""}`
    return MEDIA_LABELS[media.mediaType] ?? "Mídia"
}

/** Texto curto de uma mensagem para listas e prévias (sem Mongoose em runtime: só tipos). */
export function messagePreviewText(tipo: MessageType, conteudo: MessageContent | null | undefined): string {
    const content = conteudo ?? {}
    switch (tipo) {
        case "text":
            return content.texto ?? ""
        case "template":
            return content.texto ?? `Template ${content.templateName ?? ""}`.trim()
        case "interactive_buttons":
        case "interactive_list":
        case "interactive_cta_url":
        case "location_request":
            return content.texto ?? "Mensagem interativa"
        case "button_reply":
            return content.texto ?? "Botão respondido"
        case "media":
            return mediaPreview(content)
        case "sticker":
            return "Figurinha"
        case "location":
            return content.localizacao?.name ? `Localização: ${content.localizacao.name}` : "Localização"
        case "contacts": {
            const contacts = content.contatos ?? []
            if (contacts.length > 1) return `${contacts.length} contatos`
            return contacts[0]?.nome ? `Contato: ${contacts[0].nome}` : "Contato"
        }
        case "flow_reply":
            return "Formulário respondido"
        case "order":
            return `Pedido do catálogo (${content.pedido?.itens.length ?? 0} ${content.pedido?.itens.length === 1 ? "item" : "itens"})`
        case "unsupported":
            return "Mensagem não suportada"
        default:
            return content.texto ?? ""
    }
}

/** Tipo da prévia na lista (ícone): o tipo da mensagem, ou `media:<tipo do arquivo>`. */
export function previewKind(tipo: MessageType, conteudo: MessageContent | null | undefined): string {
    return tipo === "media" && conteudo?.midia ? `media:${conteudo.midia.voz ? "voice" : conteudo.midia.mediaType}` : tipo
}

/** Prévia de uma reação para a lista de conversas: "Reagiu 👍 a: “texto”". */
export function reactionPreviewText(emoji: string, target: string, byUs: boolean): string {
    const who = byUs ? "Você reagiu" : "Reagiu"
    const snippet = target.length > 40 ? `${target.slice(0, 40)}…` : target
    return snippet ? `${who} ${emoji} a: “${snippet}”` : `${who} ${emoji}`
}
