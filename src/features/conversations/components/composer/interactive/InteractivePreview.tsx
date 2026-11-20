"use client"

import { ExternalLink, List, MapPin } from "lucide-react"

interface InteractivePreviewProps {
    header?: string
    body?: string
    footer?: string
    buttons?: string[]
    action?: { kind: "list" | "link" | "location"; label: string }
}

/** Prévia no balão do WhatsApp enquanto o atendente monta a mensagem interativa. */
export function InteractivePreview({ header, body, footer, buttons = [], action }: InteractivePreviewProps) {
    const Icon = action?.kind === "list" ? List : action?.kind === "link" ? ExternalLink : MapPin
    return (
        <div className="wa-chat-bg rounded-lg p-3" aria-label="Prévia da mensagem">
            <div className="max-w-[85%] rounded-lg rounded-tl-none bg-wa-in px-2.5 py-1.5 text-[13.5px] leading-[19px] text-wa-text shadow-sm">
                {header && <p className="font-semibold">{header}</p>}
                <p className="whitespace-pre-wrap break-words">{body || <span className="text-wa-muted">Texto da mensagem</span>}</p>
                {footer && <p className="mt-0.5 text-xs text-wa-muted">{footer}</p>}
                {buttons.filter(Boolean).length > 0 && (
                    <ul className="mt-1.5 grid gap-1 border-t border-wa-border pt-1.5">
                        {buttons.filter(Boolean).map((title, index) => (
                            <li key={`${title}-${index}`} className="text-center text-[13px] font-medium text-wa-read">
                                {title}
                            </li>
                        ))}
                    </ul>
                )}
                {action && (
                    <p className="mt-1.5 flex items-center justify-center gap-1.5 border-t border-wa-border pt-1.5 text-[13px] font-medium text-wa-read">
                        <Icon className="h-4 w-4" aria-hidden /> {action.label || "…"}
                    </p>
                )}
            </div>
        </div>
    )
}
