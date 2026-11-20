import type { MessageDto } from "../types"
import { isTempId } from "./timeline"

/**
 * Exibição de arquivos nos balões. O `src` passa pela rota da empresa (auth + escopo) que
 * redireciona para a URL assinada; `<img>`/`<audio>` não usam o axios, então levam `/api`.
 */

export function messageMediaSrc(slug: string, conversationId: string, messageId: string, options: { download?: boolean; attempt?: number } = {}): string {
    const params = new URLSearchParams()
    if (options.download) params.set("download", "1")
    if (options.attempt) params.set("t", String(options.attempt))
    const query = params.toString()
    return `/api/${slug}/conversations/${conversationId}/messages/${messageId}/media${query ? `?${query}` : ""}`
}

/** Fonte do arquivo do balão: miniatura local (otimista) → rota do CRM → nenhuma (ainda subindo). */
export function bubbleMediaSrc(message: MessageDto, slug: string, conversationId: string, attempt = 0): string | null {
    if (message.local?.previewUrl) return message.local.previewUrl
    if (isTempId(message.id)) return null
    if (message.conteudo.midia?.status === "expirada") return null
    return messageMediaSrc(slug, conversationId, message.id, { attempt })
}

const DOCUMENT_KINDS: Array<{ test: RegExp; label: string; tone: string }> = [
    { test: /pdf/, label: "PDF", tone: "bg-red-500" },
    { test: /word|msword|\.docx?$/, label: "DOC", tone: "bg-blue-600" },
    { test: /sheet|excel|csv|\.xlsx?$/, label: "XLS", tone: "bg-emerald-600" },
    { test: /presentation|powerpoint|\.pptx?$/, label: "PPT", tone: "bg-orange-500" },
    { test: /text\/plain|\.txt$/, label: "TXT", tone: "bg-slate-500" },
]

/** Rótulo curto e cor do ícone do documento (padrão do WhatsApp). */
export function documentKind(fileName: string | undefined, mimeType: string | undefined): { label: string; tone: string } {
    const haystack = `${mimeType ?? ""} ${fileName?.toLowerCase() ?? ""}`
    const found = DOCUMENT_KINDS.find((kind) => kind.test.test(haystack))
    if (found) return { label: found.label, tone: found.tone }
    const extension = fileName?.split(".").pop()
    return { label: extension && extension !== fileName ? extension.toUpperCase().slice(0, 4) : "ARQ", tone: "bg-slate-500" }
}
