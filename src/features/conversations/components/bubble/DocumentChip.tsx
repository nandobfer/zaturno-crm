"use client"

import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { formatBytes } from "../../utils/media-rules"
import { documentKind } from "../../utils/media-display"

interface DocumentChipProps {
    fileName: string | undefined
    mimeType?: string
    fileSize?: number | null
    /** Mensagem de saída (fundo do balão enviado). */
    out: boolean
    /** Ação à direita (ex.: baixar). */
    action?: ReactNode
    /** Clicar no cartão abre o documento (ex.: prévia no simulador). */
    onOpen?: () => void
    /** Camadas sobre o cartão (ex.: progresso do envio). */
    children?: ReactNode
}

/** Cartão de documento no padrão do WhatsApp Web: tipo, nome, tamanho e a ação. */
export function DocumentChip({ fileName, mimeType, fileSize, out, action, onOpen, children }: DocumentChipProps) {
    const doc = documentKind(fileName, mimeType)
    const className = cn("relative flex w-72 max-w-full items-center gap-3 rounded-md p-2.5 text-left", out ? "bg-black/5" : "bg-wa-panel", onOpen && "transition-colors hover:bg-black/10")
    const content = (
        <>
            <span className={cn("flex h-10 w-8 shrink-0 items-end justify-center rounded-sm pb-1 text-[9px] font-bold text-white", doc.tone)} aria-hidden>
                {doc.label}
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-wa-text">{fileName ?? "Documento"}</p>
                <p className="text-[11px] text-wa-muted">
                    {doc.label}
                    {fileSize ? ` · ${formatBytes(fileSize)}` : ""}
                </p>
            </div>
            {action}
            {children}
        </>
    )
    if (onOpen) {
        return (
            <button type="button" onClick={onOpen} className={className} aria-label={`Abrir ${fileName ?? "documento"}`}>
                {content}
            </button>
        )
    }
    return <div className={className}>{content}</div>
}
