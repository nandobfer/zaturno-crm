"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { BookOpen, Loader2, Sparkles, Trash2 } from "lucide-react"
import { AiSuggestedBadge } from "@/components/ui/ai-suggested-badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { IconAction } from "@/components/crm/icon-action"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import type { KnowledgeCardDto } from "../../types"
import { useDeleteKnowledgeCard, useKnowledgeCards, useSuggestKnowledgeCards } from "../../hooks/useSalesAgent"
import { KnowledgeCardDialog } from "./KnowledgeCardDialog"
import { NewFamilyForm } from "./NewFamilyForm"

export const FAMILY_DELETE_BLOCKED = "A família é uma opção do atributo e não pode ser excluída (os produtos ficariam sem família). Para deixar de usar, arquive o atributo em Atributos do produto."

/**
 * Fichas das famílias (aba Conhecimento): escrever/editar (diálogo), excluir a ficha (volta a "Sem
 * ficha"), criar uma família nova (opção do atributo) e "Sugerir fichas" com a IA.
 */
export function KnowledgeCardList({ familiaChave, aiAvailable, canManageAttributes }: { familiaChave: string; aiAvailable: boolean; canManageAttributes: boolean }) {
    const cards = useKnowledgeCards(true)
    const suggest = useSuggestKnowledgeCards()
    const remove = useDeleteKnowledgeCard()
    const [editing, setEditing] = useState<KnowledgeCardDto | null>(null)
    const [deleting, setDeleting] = useState<KnowledgeCardDto | null>(null)
    const fichas = cards.data?.fichas ?? []

    return (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-md border bg-card p-4" aria-labelledby="cards-title">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3 id="cards-title" className="text-sm font-semibold">
                        Fichas{cards.data?.familiaAtributo ? ` · ${cards.data.familiaAtributo.rotulo}` : ""}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">Clique numa família para escrever ou editar a ficha. Só fichas ativas vão ao agente.</p>
                </div>
                <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={!aiAvailable || suggest.isPending} title={aiAvailable ? undefined : "O serviço de IA está indisponível"} onClick={() => suggest.mutate()}>
                    {suggest.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />} Sugerir fichas
                </Button>
            </div>
            {cards.isLoading ? (
                <Skeleton className="mt-3 h-32 w-full" />
            ) : cards.isError ? (
                <ErrorState title="Não foi possível carregar as fichas" onRetry={() => void cards.refetch()} />
            ) : fichas.length === 0 ? (
                <EmptyState icon={BookOpen} title="Nenhuma família" description={canManageAttributes ? 'O atributo escolhido ainda não tem opções. Crie a primeira em "Nova família".' : "O atributo escolhido ainda não tem opções."} className="py-6" />
            ) : (
                <ul className="mt-3 divide-y">
                    <AnimatePresence initial={false}>
                        {fichas.map((card) => (
                            <motion.li key={card.familia} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center gap-2">
                                <button type="button" className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left hover:bg-muted/50" onClick={() => setEditing(card)}>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-medium">{card.familia}</span>
                                        <span className="block truncate text-xs text-muted-foreground">{card.paraQueServe || "Sem ficha: apresentada só pelos atributos"}</span>
                                    </span>
                                    {card.sugeridaPorIa && <AiSuggestedBadge />}
                                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", card.ativa ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>{card.ativa ? "Ativa" : card.id ? "Inativa" : "Sem ficha"}</span>
                                    <span className="w-20 text-right text-xs text-muted-foreground">{card.produtos} produto(s)</span>
                                </button>
                                <IconAction icon={Trash2} tone="danger" label={card.id ? `Excluir a ficha de ${card.familia}` : `Excluir ${card.familia}`} disabledReason={card.id ? null : FAMILY_DELETE_BLOCKED} busy={remove.isPending && remove.variables === card.familia} onClick={() => setDeleting(card)} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            {canManageAttributes && <NewFamilyForm chave={familiaChave} />}
            <KnowledgeCardDialog card={editing} families={fichas.map((card) => card.familia)} onClose={() => setEditing(null)} onDelete={(card) => setDeleting(card)} />
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Excluir a ficha de ${deleting?.familia ?? ""}?`}
                description="A família continua no catálogo e passa a ser apresentada pelo agente só pelos atributos dos produtos."
                confirmLabel="Excluir ficha"
                variant="destructive"
                pending={remove.isPending}
                onConfirm={() => {
                    if (!deleting) return
                    const familia = deleting.familia
                    setDeleting(null)
                    setEditing(null)
                    remove.mutate(familia)
                }}
            />
        </motion.section>
    )
}
