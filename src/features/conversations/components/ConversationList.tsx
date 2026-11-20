"use client"

import { useEffect, useRef } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { Inbox, Loader2, MessageSquare, UserCheck } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { EmptyState } from "@/components/feedback/EmptyState"
import type { ConversationListItemDto } from "../types"
import { ConversationListItem } from "./ConversationListItem"

/** Acima deste total a lista é virtualizada (TanStack Virtual). */
export const VIRTUALIZE_ABOVE = 50
const ROW_HEIGHT = 84

interface ConversationListProps {
    items: ConversationListItemDto[]
    activeId: string | null
    onSelect: (id: string) => void
    isLoading: boolean
    isError: boolean
    onRetry: () => void
    hasMore: boolean
    loadingMore: boolean
    onLoadMore: () => void
    filtered: boolean
    /** Chip "Bolsão" selecionado (estado vazio próprio). */
    bolsao?: boolean
    /** Chip "Minhas" ligado (estado vazio próprio quando não há outros filtros). */
    minhas?: boolean
    /** Modo "Selecionar" (GO-DEV-710): caixas de seleção em cada conversa. */
    selection?: { selected: ReadonlySet<string>; onToggle: (id: string) => void } | null
}

/** Lista de conversas: animada (reordenação) até 50 itens; virtualizada acima disso. */
export function ConversationList({ items, activeId, onSelect, isLoading, isError, onRetry, hasMore, loadingMore, onLoadMore, filtered, bolsao = false, minhas = false, selection = null }: ConversationListProps) {
    const itemSelection = (id: string) => (selection ? { checked: selection.selected.has(id), onToggle: selection.onToggle } : null)
    const reduceMotion = useReducedMotion()
    const scrollRef = useRef<HTMLDivElement>(null)
    const virtual = items.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: virtual ? items.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8 })
    const virtualItems = virtualizer.getVirtualItems()
    const lastVisible = virtualItems.at(-1)?.index ?? -1

    // Paginação por cursor: ao chegar perto do fim da lista virtualizada, busca a próxima página.
    useEffect(() => {
        if (virtual && hasMore && !loadingMore && lastVisible >= items.length - 5) onLoadMore()
    }, [virtual, hasMore, loadingMore, lastVisible, items.length, onLoadMore])

    if (isLoading) {
        return (
            <div className="space-y-1 p-3" aria-busy="true">
                {Array.from({ length: 6 }, (_, index) => (
                    <div key={index} className="flex items-center gap-3 py-2">
                        <Skeleton className="h-11 w-11 rounded-full" />
                        <div className="flex-1 space-y-1.5">
                            <Skeleton className="h-3.5 w-2/3" />
                            <Skeleton className="h-3 w-full" />
                        </div>
                    </div>
                ))}
            </div>
        )
    }
    if (isError) return <ErrorState title="Não foi possível carregar as conversas" onRetry={onRetry} />
    if (items.length === 0) {
        if (bolsao) return <EmptyState icon={Inbox} title="Nenhuma conversa no Bolsão" description="Conversas de clientes inativos ou sem vendedor disponível aparecem aqui para quem assumir primeiro." />
        if (minhas) return <EmptyState icon={UserCheck} title="Nenhuma conversa com você" description="As conversas que você assumir ou que forem atribuídas a você aparecem aqui. Ajuste os filtros para ver as demais." />
        return <EmptyState icon={MessageSquare} title={filtered ? "Nenhuma conversa encontrada" : "Nenhuma conversa ainda"} description={filtered ? "Ajuste a busca ou os filtros." : "As conversas do WhatsApp aparecem aqui assim que chegarem."} />
    }

    const loadMore = hasMore && !virtual && (
        <div className="flex justify-center p-3">
            <button type="button" onClick={onLoadMore} disabled={loadingMore} className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline disabled:opacity-60">
                {loadingMore && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />} Carregar mais conversas
            </button>
        </div>
    )

    return (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto" role="list" aria-label="Conversas">
            {virtual ? (
                <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                    {virtualItems.map((row) => {
                        const conversation = items[row.index]!
                        return (
                            <div key={conversation.id} role="listitem" data-index={row.index} ref={virtualizer.measureElement} className="absolute left-0 top-0 w-full" style={{ transform: `translateY(${row.start}px)` }}>
                                <ConversationListItem conversation={conversation} active={conversation.id === activeId} onSelect={onSelect} selection={itemSelection(conversation.id)} />
                            </div>
                        )
                    })}
                </div>
            ) : (
                <AnimatePresence initial={false}>
                    {items.map((conversation) => (
                        <motion.div
                            key={conversation.id}
                            role="listitem"
                            layout={reduceMotion ? false : "position"}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                        >
                            <ConversationListItem conversation={conversation} active={conversation.id === activeId} onSelect={onSelect} selection={itemSelection(conversation.id)} />
                        </motion.div>
                    ))}
                </AnimatePresence>
            )}
            {loadMore}
            {virtual && loadingMore && (
                <div className="flex justify-center p-2">
                    <Loader2 className="h-4 w-4 animate-spin text-wa-icon" aria-label="Carregando mais conversas" />
                </div>
            )}
        </div>
    )
}
