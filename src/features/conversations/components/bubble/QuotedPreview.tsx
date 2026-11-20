"use client"

import { Camera, FileText, MapPin, Mic, Sticker, UserRound, Video } from "lucide-react"
import { cn } from "@/lib/utils"
import type { QuotedMessageDto } from "../../types"

const ICON_CLASS = "h-3.5 w-3.5 shrink-0"

function QuoteIcon({ quoted }: { quoted: Pick<QuotedMessageDto, "tipo" | "mediaType"> }) {
    if (quoted.tipo === "sticker") return <Sticker className={ICON_CLASS} aria-hidden />
    if (quoted.tipo === "location") return <MapPin className={ICON_CLASS} aria-hidden />
    if (quoted.tipo === "contacts") return <UserRound className={ICON_CLASS} aria-hidden />
    if (quoted.tipo !== "media") return null
    if (quoted.mediaType === "image") return <Camera className={ICON_CLASS} aria-hidden />
    if (quoted.mediaType === "video") return <Video className={ICON_CLASS} aria-hidden />
    if (quoted.mediaType === "audio") return <Mic className={ICON_CLASS} aria-hidden />
    return <FileText className={ICON_CLASS} aria-hidden />
}

interface QuotedPreviewProps {
    quoted: QuotedMessageDto
    /** Nome do cliente (mensagens de entrada). */
    contactName: string
    onClick?: () => void
    className?: string
}

/** Mensagem citada: barra colorida, autor e prévia (no balão e na barra de resposta do compositor). */
export function QuotedPreview({ quoted, contactName, onClick, className }: QuotedPreviewProps) {
    const author = quoted.direcao === "entrada" ? contactName : (quoted.autorNome ?? "Você")
    const content = (
        <>
            <span className={cn("absolute inset-y-0 left-0 w-1", quoted.direcao === "entrada" ? "bg-violet-500" : "bg-wa-header")} aria-hidden />
            <span className={cn("block truncate text-xs font-semibold", quoted.direcao === "entrada" ? "text-violet-600" : "text-wa-header")}>{author}</span>
            <span className="flex items-center gap-1 text-xs text-wa-muted">
                <QuoteIcon quoted={quoted} />
                <span className="line-clamp-2 break-words">{quoted.previa || "Mensagem"}</span>
            </span>
        </>
    )
    const classes = cn("relative block w-full overflow-hidden rounded-md bg-black/5 py-1 pl-3 pr-2 text-left", className)
    return onClick ? (
        <button type="button" onClick={onClick} className={cn(classes, "hover:bg-black/10")} aria-label={`Ir para a mensagem citada de ${author}`}>
            {content}
        </button>
    ) : (
        <div className={classes}>{content}</div>
    )
}
