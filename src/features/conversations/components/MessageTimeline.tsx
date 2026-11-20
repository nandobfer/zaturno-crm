"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { AnimatePresence } from "framer-motion"
import { Loader2, MessagesSquare } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { MessageDto, TimelineItemDto } from "../types"
import { buildTimelineRows } from "../utils/timeline"
import { DateDivider } from "./DateDivider"
import { EventPill } from "./EventPill"
import { AgentSummaryCard } from "@/features/sales-agent/components/conversation/AgentSummaryCard"
import { MessageBubble } from "./MessageBubble"

interface MessageTimelineProps {
    items: TimelineItemDto[]
    isLoading?: boolean
    isError?: boolean
    onRetryLoad?: () => void
    hasOlder?: boolean
    loadingOlder?: boolean
    onLoadOlder?: () => void
    /** Cliente em opt-out: botões interativos ficam encerrados (FR-038). */
    optOut: boolean
    canRetry: boolean
    onRetryMessage?: (message: MessageDto) => void
    conversationId: string
    contactName: string
    currentUserId: string | null
    /** Responder citando e reagir (mesmos guardas do texto). */
    canInteract?: boolean
    onReply?: (message: MessageDto) => void
    onReact?: (message: MessageDto, emoji: string) => void
    onOpenMedia?: (message: MessageDto) => void
    /** Coluna estreita (ex.: card da ficha): menos respiro lateral e balões mais largos. */
    compact?: boolean
    className?: string
}

/** Linha do tempo com fundo do WhatsApp: divisores de data, balões e pílulas de evento. */
export function MessageTimeline(props: MessageTimelineProps) {
    const { items, isLoading, isError, onRetryLoad, hasOlder, loadingOlder, onLoadOlder, optOut, canRetry, onRetryMessage } = props
    const rows = useMemo(() => buildTimelineRows(items), [items])
    const scrollRef = useRef<HTMLDivElement>(null)
    const lastKey = items.at(-1)?.id
    const [highlighted, setHighlighted] = useState<string | null>(null)

    // Clicar na citação rola até a mensagem original e a destaca por um instante.
    const jumpTo = useCallback((messageId: string) => {
        const node = scrollRef.current?.querySelector<HTMLElement>(`[data-message-id="${messageId.replace(/["\\]/g, "\\$&")}"]`)
        if (!node) {
            toast.info("A mensagem citada é mais antiga. Carregue as mensagens anteriores para vê-la.")
            return
        }
        node.scrollIntoView({ block: "center", behavior: "smooth" })
        setHighlighted(messageId)
        setTimeout(() => setHighlighted((current) => (current === messageId ? null : current)), 1600)
    }, [])

    // Nova mensagem no fim (recebida ou enviada) leva a conversa para baixo.
    useEffect(() => {
        const node = scrollRef.current
        if (node && typeof node.scrollTo === "function") node.scrollTo({ top: node.scrollHeight })
    }, [lastKey])

    return (
        <div
            ref={scrollRef}
            className={cn("wa-chat-bg min-h-0 flex-1 overflow-y-auto px-2 py-3", !props.compact && "md:px-10", props.className)}
            aria-live="polite"
            aria-label="Mensagens da conversa"
        >
            {isLoading ? (
                <div className="space-y-3" aria-busy="true">
                    <Skeleton className="h-10 w-2/5 bg-wa-in" />
                    <Skeleton className="ml-auto h-10 w-1/3 bg-wa-out" />
                    <Skeleton className="h-14 w-1/2 bg-wa-in" />
                </div>
            ) : isError ? (
                <ErrorState title="Não foi possível carregar as mensagens" onRetry={onRetryLoad} />
            ) : rows.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-wa-muted">
                    <MessagesSquare className="h-8 w-8" aria-hidden />
                    Nenhuma mensagem nesta conversa ainda.
                </div>
            ) : (
                <>
                    {hasOlder && (
                        <div className="mb-2 flex justify-center">
                            <button
                                type="button"
                                onClick={onLoadOlder}
                                disabled={loadingOlder}
                                className="inline-flex items-center gap-1.5 rounded-full bg-wa-in px-3 py-1 text-xs font-medium text-wa-muted shadow-sm hover:text-wa-text disabled:opacity-60"
                            >
                                {loadingOlder && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />} Carregar mensagens anteriores
                            </button>
                        </div>
                    )}
                    <AnimatePresence initial={false}>
                        {rows.map((row) =>
                            row.type === "divider" ? (
                                <DateDivider key={row.key} label={row.label} />
                            ) : row.type === "event" ? (
                                row.event.tipo === "agente_resumo" ? <AgentSummaryCard key={row.key} event={row.event} /> : <EventPill key={row.key} event={row.event} />
                            ) : (
                                <MessageBubble
                                    key={row.key}
                                    message={row.message}
                                    firstOfSequence={row.firstOfSequence}
                                    buttonsActive={row.isLastMessage && !optOut}
                                    chosenButtonId={row.chosenButtonId}
                                    canRetry={canRetry}
                                    onRetry={onRetryMessage}
                                    conversationId={props.conversationId}
                                    contactName={props.contactName}
                                    currentUserId={props.currentUserId}
                                    canInteract={props.canInteract}
                                    highlighted={highlighted === row.message.id}
                                    onReply={props.onReply}
                                    onReact={props.onReact}
                                    onOpenMedia={props.onOpenMedia}
                                    onJumpTo={jumpTo}
                                    compact={props.compact}
                                />
                            ),
                        )}
                    </AnimatePresence>
                </>
            )}
        </div>
    )
}
