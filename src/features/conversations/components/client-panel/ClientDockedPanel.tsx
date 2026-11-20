"use client"

import { useEffect, useRef } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useResizeHandle } from "../../hooks/useResizeHandle"
import type { WidthBounds } from "../../utils/client-panel-width"
import { CHAT_HEADER_HEIGHT } from "../chat-layout"
import { ClientPanelContent } from "./ClientPanelContent"
import { ColumnResizeHandle } from "./ColumnResizeHandle"

export const CLIENT_PANEL_ID = "painel-cliente"
export const CLIENT_PANEL_TITLE_ID = "painel-cliente-titulo"

interface ClientDockedPanelProps {
    slug: string
    clientId: string | null
    conversationId?: string
    contactId?: string
    open: boolean
    onClose: () => void
    /** Largura atual (já dentro dos limites) e limites do divisor arrastável. */
    width: number
    bounds: WidthBounds
    onWidthChange: (width: number) => void
    /** Duplo clique no divisor: volta à largura inicial. */
    onResetWidth: () => void
}

/**
 * Painel do cliente como coluna à direita da conversa (GO-DEV-900), na tela larga: abre e fecha
 * deslizando a largura, com rolagem só no conteúdo e o cabeçalho fixo na mesma altura do cabeçalho
 * da conversa. A borda esquerda é um divisor arrastável (mínimas de cada coluna). Não fecha com Esc:
 * os diálogos abertos dele (assistente de proposta, estoque) propagam a tecla pela árvore.
 */
export function ClientDockedPanel({ slug, clientId, conversationId, contactId, open, onClose, width, bounds, onWidthChange, onResetWidth }: ClientDockedPanelProps) {
    const reduceMotion = useReducedMotion()
    const resize = useResizeHandle({ width, bounds, onChange: onWidthChange, onReset: onResetWidth })
    const titleRef = useRef<HTMLHeadingElement>(null)
    // Foco no título só quando a pessoa abre agora (recarregar com o painel aberto não rouba o foco).
    const wasOpen = useRef(open)
    useEffect(() => {
        if (open && !wasOpen.current) titleRef.current?.focus()
        wasOpen.current = open
    }, [open])
    // Arrastando, a largura acompanha o cursor sem animação.
    const duration = reduceMotion || resize.dragging ? 0 : 0.22

    return (
        <AnimatePresence initial={false}>
            {open && (
                <motion.aside
                    key={CLIENT_PANEL_ID}
                    id={CLIENT_PANEL_ID}
                    aria-labelledby={CLIENT_PANEL_TITLE_ID}
                    data-width={width}
                    className={cn("relative min-h-0 shrink-0 overflow-hidden border-l border-wa-border bg-background", resize.dragging && "select-none")}
                    initial={{ width: 0, opacity: 0 }}
                    animate={{ width, opacity: 1 }}
                    exit={{ width: 0, opacity: 0 }}
                    transition={{ duration, ease: "easeOut" }}
                >
                    <ColumnResizeHandle handle={resize} controls={CLIENT_PANEL_ID} label="Redimensionar painel do cliente" />
                    {/* Largura fixa por dentro: o conteúdo não se reorganiza durante a animação. */}
                    <div className="flex h-full min-h-0 flex-col" style={{ width }}>
                        <ClientPanelContent
                            slug={slug}
                            clientId={clientId}
                            conversationId={conversationId}
                            contactId={contactId}
                            open
                            bodyClassName="min-h-0 flex-1 overflow-y-auto px-4 pb-6"
                            renderHeader={({ title, description }) => (
                                <header className={cn(CHAT_HEADER_HEIGHT, "flex shrink-0 items-center gap-2 border-b border-wa-border bg-wa-panel px-4")}>
                                    <div className="min-w-0 flex-1">
                                        <h2 ref={titleRef} id={CLIENT_PANEL_TITLE_ID} tabIndex={-1} className="truncate text-sm font-semibold text-wa-text outline-none">
                                            {title}
                                        </h2>
                                        <p className="truncate text-xs text-wa-muted">{description}</p>
                                    </div>
                                    <Button type="button" size="icon" variant="ghost" onClick={onClose} aria-label="Fechar painel do cliente" title="Fechar painel do cliente" className="text-wa-icon">
                                        <X aria-hidden />
                                    </Button>
                                </header>
                            )}
                        />
                    </div>
                </motion.aside>
            )}
        </AnimatePresence>
    )
}
