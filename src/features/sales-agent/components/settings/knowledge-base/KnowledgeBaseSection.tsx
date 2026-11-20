"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { BookOpen, FileUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { KNOWLEDGE_HELP_TEXT, KNOWLEDGE_MESSAGES } from "../../../knowledge/constants"
import type { KnowledgeDocumentDto } from "../../../knowledge/types"
import { useDeleteKnowledgeDocument, useKnowledgeBase, useKnowledgeRealtime, useRetryKnowledgeDocument, useToggleKnowledgeDocument } from "../../../hooks/useKnowledgeBase"
import { AddDocumentDialog } from "./AddDocumentDialog"
import { KnowledgeDocumentRow } from "./KnowledgeDocumentRow"
import { SuggestionsReviewDialog } from "./SuggestionsReviewDialog"

/**
 * Bloco "Base de conhecimento" (aba Conhecimento, abaixo das Fichas, issue #285): documentos da
 * empresa que a IA lê para sugerir famílias, fichas e atributos e que o agente consulta nas conversas.
 */
export function KnowledgeBaseSection() {
    useKnowledgeRealtime()
    const base = useKnowledgeBase()
    const toggle = useToggleKnowledgeDocument()
    const remove = useDeleteKnowledgeDocument()
    const retry = useRetryKnowledgeDocument()
    const [adding, setAdding] = useState(false)
    const [replacing, setReplacing] = useState<KnowledgeDocumentDto | null>(null)
    const [reviewing, setReviewing] = useState<KnowledgeDocumentDto | null>(null)
    const [deleting, setDeleting] = useState<KnowledgeDocumentDto | null>(null)
    const docs = base.data?.documentos ?? []
    const full = base.data ? docs.length >= base.data.limite : false
    const unavailable = base.data && !base.data.leitura.available ? KNOWLEDGE_MESSAGES.aiUnavailable : null
    const addBlocked = unavailable ?? (full ? KNOWLEDGE_MESSAGES.tooMany : null)

    return (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-md border bg-card p-4" aria-labelledby="knowledge-base-title">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    <h3 id="knowledge-base-title" className="text-sm font-semibold">
                        Base de conhecimento{base.data ? ` · ${docs.length} de ${base.data.limite}` : ""}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{KNOWLEDGE_HELP_TEXT}</p>
                </div>
                <Button type="button" size="sm" className="gap-1.5" disabled={!base.data || Boolean(addBlocked)} title={addBlocked ?? undefined} onClick={() => setAdding(true)}>
                    <FileUp className="h-4 w-4" aria-hidden /> Adicionar documento
                </Button>
            </div>
            <AnimatePresence initial={false}>
                {unavailable && (
                    <motion.p key="ai" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                        {unavailable}
                    </motion.p>
                )}
            </AnimatePresence>
            {base.isLoading ? (
                <Skeleton className="mt-3 h-24 w-full" />
            ) : base.isError ? (
                <ErrorState title="Não foi possível carregar a base de conhecimento" onRetry={() => void base.refetch()} />
            ) : docs.length === 0 ? (
                <EmptyState
                    icon={BookOpen}
                    title="Nenhum documento na base"
                    description="Suba o primeiro catálogo, folheto ou tabela de aplicação dos produtos."
                    actionLabel={addBlocked ? undefined : "Adicionar documento"}
                    onAction={() => setAdding(true)}
                    className="py-6"
                />
            ) : (
                <ul className="mt-3 divide-y">
                    <AnimatePresence initial={false}>
                        {docs.map((doc) => (
                            <KnowledgeDocumentRow
                                key={doc.id}
                                doc={doc}
                                onToggle={(ativo) => toggle.mutate({ id: doc.id, ativo })}
                                onReplace={() => setReplacing(doc)}
                                onReview={() => setReviewing(doc)}
                                onDelete={() => setDeleting(doc)}
                                onRetry={() => retry.mutate(doc.id)}
                                retrying={retry.isPending && retry.variables === doc.id}
                            />
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            <AddDocumentDialog open={adding || replacing !== null} replacing={replacing} onClose={() => (setAdding(false), setReplacing(null))} />
            <SuggestionsReviewDialog document={reviewing} onClose={() => setReviewing(null)} />
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Excluir documento?"
                description={deleting ? KNOWLEDGE_MESSAGES.deleteConfirm(deleting.nome) : undefined}
                confirmLabel="Excluir documento"
                variant="destructive"
                pending={remove.isPending}
                onConfirm={() => {
                    if (!deleting) return
                    const doc = deleting
                    setDeleting(null)
                    remove.mutate(doc)
                }}
            />
        </motion.section>
    )
}
