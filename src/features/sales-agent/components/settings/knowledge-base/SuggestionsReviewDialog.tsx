"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { OptionTabs } from "@/components/crm/option-tabs"
import { tabSwap } from "@/components/motion/presets"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import type { KnowledgeDocumentDto } from "../../../knowledge/types"
import { useDecideKnowledgeSuggestions, useKnowledgeSuggestions } from "../../../hooks/useKnowledgeBase"
import { AttributeSuggestionsTab } from "./AttributeSuggestionsTab"
import { CardSuggestions, FamilySuggestions } from "./FamilyCardSuggestions"

type Tab = "familias" | "fichas" | "atributos"

/**
 * "Ver sugestões": revisão das sugestões da IA para um documento, em três abas (Famílias, Fichas e
 * Atributos). Nada vale para o agente antes do aceite; recusada não volta.
 */
export function SuggestionsReviewDialog({ document, onClose }: { document: KnowledgeDocumentDto | null; onClose: () => void }) {
    const open = document !== null
    const { isVisible, panelProps } = useDialogPresence(open)
    const [tab, setTab] = useState<Tab>("familias")
    const query = useKnowledgeSuggestions(document?.id ?? null)
    const decide = useDecideKnowledgeSuggestions(document?.id ?? "")
    const data = query.data
    const onDecide = (ids: string[], decisao: "aceitar" | "recusar", ficha?: Parameters<typeof decide.mutate>[0]["ficha"]) => {
        if (ids.length) decide.mutate({ ids, decisao, ...(ficha ? { ficha } : {}) })
    }

    if (!isVisible) return null
    const count = (rows: unknown[] | undefined) => (rows?.length ? ` (${rows.length})` : "")
    return (
        <Dialog open={isVisible} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col overflow-hidden p-0">
                <motion.div {...panelProps} className="flex min-h-0 flex-col">
                    <DialogHeader className="border-b px-6 py-4">
                        <DialogTitle>Sugestões de {document?.nome}</DialogTitle>
                        <DialogDescription>A IA só usou o que está no documento e nunca troca o que já foi preenchido. Nada vale para o agente antes de você aceitar.</DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                        <OptionTabs<Tab>
                            value={tab}
                            onChange={setTab}
                            aria-label="Tipo de sugestão"
                            options={[
                                { value: "familias", label: `Famílias${count(data?.familias)}` },
                                { value: "fichas", label: `Fichas${count(data?.fichas)}` },
                                { value: "atributos", label: `Atributos${count(data?.atributos)}` },
                            ]}
                        />
                        {query.isLoading ? (
                            <Skeleton className="h-40 w-full" />
                        ) : query.isError || !data ? (
                            <ErrorState title="Não foi possível carregar as sugestões" onRetry={() => void query.refetch()} />
                        ) : (
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.div key={tab} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                                    {tab === "familias" && <FamilySuggestions rows={data.familias} canAccept={data.podeAlterarProdutos} pending={decide.isPending} onDecide={onDecide} />}
                                    {tab === "fichas" && <CardSuggestions rows={data.fichas} pending={decide.isPending} onDecide={onDecide} />}
                                    {tab === "atributos" && <AttributeSuggestionsTab rows={data.atributos} canAccept={data.podeAlterarProdutos} pending={decide.isPending} onDecide={onDecide} />}
                                </motion.div>
                            </AnimatePresence>
                        )}
                    </div>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
