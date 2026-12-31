"use client"

import { FileText, Forward, Megaphone } from "lucide-react"
import type { MessageDto } from "../../types"
import { messagePreviewText } from "../../utils/message-text"
import { InteractiveButtons } from "../InteractiveButtons"
import { MediaContent } from "./MediaContent"
import { TemplateButtons } from "./TemplateButtons"
import { WhatsAppFormattedText } from "@/features/settings/components/whatsapp/template-form/preview/WhatsAppFormattedText"
import { QuotedPreview } from "./QuotedPreview"
import { ContactsCard, FlowReplyCard, InteractiveFooter, LocationCard, OrderCard } from "./StructuredContent"

interface MessageBodyProps {
    message: MessageDto
    slug: string
    conversationId: string
    contactName: string
    buttonsActive: boolean
    chosenButtonId: string | null
    onOpenMedia?: (message: MessageDto) => void
    onJumpTo?: (messageId: string) => void
}

const VISUAL = new Set(["image", "video"])

/** Mídia visual sem legenda: a hora fica sobre a imagem (padrão WhatsApp). */
export function isBareVisualMedia(message: MessageDto): boolean {
    const media = message.conteudo.midia
    return message.tipo === "media" && Boolean(media && VISUAL.has(media.mediaType) && !media.caption)
}

/** Só o tipo informado pela Meta decide o rótulo; sem ele, nada é presumido. */
function originText(sourceType: string | undefined): string {
    if (sourceType === "ad") return "Veio de um anúncio"
    if (sourceType === "post") return "Veio de uma publicação"
    return "Origem não confirmada"
}

/** Texto do balão (legenda, corpo da interativa ou texto) — vazio quando o cartão já diz tudo. */
function bodyText(message: MessageDto): string {
    const content = message.conteudo
    switch (message.tipo) {
        case "media":
            return content.midia?.caption ?? ""
        case "order":
            return content.texto ?? ""
        case "sticker":
        case "location":
        case "contacts":
        case "flow_reply":
            return ""
        case "unsupported":
            return content.texto || "Mensagem não suportada. Veja no celular."
        default:
            return messagePreviewText(message.tipo, content)
    }
}

export function MessageBody({ message, slug, conversationId, contactName, buttonsActive, chosenButtonId, onOpenMedia, onJumpTo }: MessageBodyProps) {
    const content = message.conteudo
    const text = bodyText(message)
    const buttons = message.tipo === "interactive_buttons" ? (content.botoes ?? []) : []
    return (
        <>
            {content.origemAnuncio && (
                <div className="mb-1 flex items-center gap-2 rounded-md bg-black/5 p-1.5 text-xs">
                    <Megaphone className="h-4 w-4 shrink-0 text-wa-header" aria-hidden />
                    <span className="min-w-0">
                        <span className="block font-semibold text-wa-text">{originText(content.origemAnuncio.sourceType)}</span>
                        {content.origemAnuncio.headline && <span className="block truncate text-wa-muted">{content.origemAnuncio.headline}</span>}
                    </span>
                </div>
            )}
            {content.encaminhada && (
                <p className="mb-0.5 flex items-center gap-1 text-[11px] italic text-wa-muted">
                    <Forward className="h-3 w-3" aria-hidden /> Encaminhada
                </p>
            )}
            {message.citada && <QuotedPreview quoted={message.citada} contactName={contactName} className="mb-1" onClick={onJumpTo ? () => onJumpTo(message.citada!.id) : undefined} />}
            {message.tipo === "template" && (
                <p className="mb-0.5 flex items-center gap-1 text-[11px] text-wa-muted">
                    <FileText className="h-3 w-3" aria-hidden /> Template
                </p>
            )}
            {content.cabecalho && <p className="mb-0.5 font-semibold">{content.cabecalho}</p>}
            {(message.tipo === "media" || message.tipo === "sticker" || (message.tipo === "template" && content.midia)) && <MediaContent message={message} slug={slug} conversationId={conversationId} onOpen={onOpenMedia} />}
            {message.tipo === "location" && <LocationCard message={message} />}
            {message.tipo === "contacts" && <ContactsCard message={message} />}
            {message.tipo === "order" && <OrderCard message={message} />}
            {message.tipo === "flow_reply" && <FlowReplyCard message={message} />}
            {text && message.tipo === "template" ? (
                <div className="mt-0.5 space-y-1 break-words">
                    <WhatsAppFormattedText text={text} />
                    <span className="inline-block w-16" aria-hidden />
                </div>
            ) : text && (
                <p className={message.tipo === "unsupported" ? "whitespace-pre-wrap break-words italic text-wa-muted" : "mt-0.5 whitespace-pre-wrap break-words"}>
                    {text}
                    {/* Reserva espaço para a hora não colidir com o texto. */}
                    <span className="inline-block w-16" aria-hidden />
                </p>
            )}
            {!text && !isBareVisualMedia(message) && message.tipo !== "sticker" && <span className="block h-4" aria-hidden />}
            {content.rodape && <p className="mt-0.5 text-[12px] text-wa-muted">{content.rodape}</p>}
            {buttons.length > 0 && <InteractiveButtons buttons={buttons} active={buttonsActive} chosenId={chosenButtonId} />}
            {message.tipo === "template" && content.botoesTemplate?.length ? <TemplateButtons buttons={content.botoesTemplate} /> : null}
            <InteractiveFooter message={message} />
        </>
    )
}
