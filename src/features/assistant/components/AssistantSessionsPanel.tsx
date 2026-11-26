"use client"

import { useMemo, useState } from "react"
import Fuse from "fuse.js"
import { motion } from "framer-motion"
import { Archive, History, MessageSquarePlus, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useAssistantSessions, useDeleteAssistantSession } from "../hooks/useAssistantSessions"
import type { AssistantSessionDto } from "../types"
import { AssistantSessionRow } from "./AssistantSessionRow"

/** Busca tolerante a erro de digitação por título e resumo. */
export function searchSessions(sessions: readonly AssistantSessionDto[], query: string, showArchived: boolean): AssistantSessionDto[] {
    const scoped = sessions.filter((session) => session.archived === showArchived)
    const term = query.trim()
    if (!term) return scoped
    return new Fuse(scoped, { keys: [{ name: "title", weight: 2 }, "summary"], threshold: 0.4, ignoreLocation: true }).search(term).map((result) => result.item)
}

interface AssistantSessionsPanelProps {
    displayName: string
    activeId: string | null
    onOpen: (id: string) => void
    onNew: () => void
    onClose: () => void
    /** Conversa excluída: a aba dela sai na hora (sem esperar a limpeza, que disputaria com o DELETE). */
    onDeleted?: (id: string) => void
}

/** Todas as conversas (cópia de `OpexSessionsPanel`): busca, arquivadas, renomear, arquivar e excluir. */
export function AssistantSessionsPanel({ displayName, activeId, onOpen, onNew, onClose, onDeleted }: AssistantSessionsPanelProps) {
    const query = useAssistantSessions()
    const [search, setSearch] = useState("")
    const [showArchived, setShowArchived] = useState(false)
    const [deleting, setDeleting] = useState<AssistantSessionDto | null>(null)
    const remove = useDeleteAssistantSession()
    const results = useMemo(() => searchSessions(query.data ?? [], search, showArchived), [query.data, search, showArchived])
    const archivedCount = (query.data ?? []).filter((session) => session.archived).length

    return (
        <motion.div
            key="sessions"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="absolute inset-0 z-10 flex flex-col bg-popover"
            role="region"
            aria-label={`Conversas com o ${displayName}`}
        >
            <div className="flex items-center gap-2 border-b px-3 py-2">
                <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar conversa por título ou resumo" aria-label="Buscar conversa" className="h-8 pl-8 text-xs" />
                </div>
                <Button type="button" size="sm" variant={showArchived ? "secondary" : "ghost"} className="h-8 gap-1.5 text-xs" onClick={() => setShowArchived((value) => !value)} aria-pressed={showArchived}>
                    <Archive className="h-3.5 w-3.5" aria-hidden /> Arquivadas{archivedCount ? ` (${archivedCount})` : ""}
                </Button>
                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={onClose} aria-label="Fechar a lista de conversas">
                    <X className="h-4 w-4" aria-hidden />
                </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {query.isLoading ? (
                    <div className="space-y-2" aria-busy>
                        {[0, 1, 2, 3].map((index) => (
                            <Skeleton key={index} className="h-14 w-full" />
                        ))}
                    </div>
                ) : query.isError ? (
                    <ErrorState title="Não foi possível carregar as conversas" description="Tente novamente em instantes." onRetry={() => void query.refetch()} />
                ) : results.length === 0 ? (
                    search.trim() ? (
                        <EmptyState icon={Search} title="Nenhuma conversa encontrada" description="Tente outras palavras do título ou do resumo." actionLabel="Limpar busca" onAction={() => setSearch("")} />
                    ) : showArchived ? (
                        <EmptyState icon={Archive} title="Nenhuma conversa arquivada" description="Conversas arquivadas aparecem aqui." actionLabel="Ver conversas ativas" onAction={() => setShowArchived(false)} />
                    ) : (
                        <EmptyState icon={History} title="Nenhuma conversa ainda" description="Cada conversa ganha título e resumo automáticos." actionLabel="Nova conversa" onAction={onNew} />
                    )
                ) : (
                    results.map((session) => <AssistantSessionRow key={session.id} session={session} active={session.id === activeId} onOpen={onOpen} onDelete={setDeleting} />)
                )}
            </div>

            <div className="border-t p-2">
                <Button type="button" variant="outline" size="sm" className="h-8 w-full gap-1.5" onClick={onNew}>
                    <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden /> Nova conversa
                </Button>
            </div>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Excluir a conversa?"
                description={`"${deleting?.title ?? ""}" e todas as mensagens dela serão excluídas. Ações já feitas pelo assistente não são desfeitas.`}
                confirmLabel="Excluir"
                variant="destructive"
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting.id, { onSuccess: (_result, id) => onDeleted?.(id) })
                    setDeleting(null)
                }}
            />
        </motion.div>
    )
}
