"use client"

import { motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { PriceChange } from "@/components/ui/price-change"
import { listContainer, listItem } from "@/components/motion/presets"
import type { ProposalRevalidationDto } from "../types"

interface RevalidationDialogProps {
    revalidation: Pick<ProposalRevalidationDto, "alteracoes" | "totalAnterior" | "totalNovo"> | null
    pending: boolean
    onCancel: () => void
    onConfirm: () => void
    /** Textos de outro uso do mesmo antes e depois (ex.: "Atualizar preços" de oferta encerrada). */
    title?: string
    description?: string
    confirmLabel?: string
    pendingLabel?: string
    /** Itens sem preço vigente (produto inativo): só podem ser removidos. */
    semPreco?: Array<{ itemId: string; descricao: string }>
}

/**
 * Revalidação de preços da nova versão de proposta vencida (TEL-008): por item, o preço anterior,
 * o novo e o motivo; total anterior e novo. Só gera depois da confirmação.
 */
export function RevalidationDialog({
    revalidation,
    pending,
    onCancel,
    onConfirm,
    title = "Os preços mudaram desde a proposta vencida",
    description = "A nova versão usa os preços vigentes destes itens. A cotação passa a valer com eles.",
    confirmLabel = "Confirmar novos preços e continuar",
    pendingLabel = "Gerando a nova versão…",
    semPreco = [],
}: RevalidationDialogProps) {
    return (
        <ConfirmDialog
            open={Boolean(revalidation)}
            onOpenChange={(open) => !open && onCancel()}
            title={title}
            description={description}
            confirmLabel={confirmLabel}
            cancelLabel="Cancelar"
            pending={pending}
            onConfirm={onConfirm}
        >
            {revalidation && (
                <div className="space-y-3">
                    <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-2">
                        {revalidation.alteracoes.map((change) => (
                            <motion.li key={change.itemId} variants={listItem} className="space-y-1 rounded-lg border p-2.5">
                                <p className="text-sm font-medium">{change.descricao}</p>
                                <PriceChange before={change.precoAnterior} after={change.precoNovo} reason={change.motivo} />
                            </motion.li>
                        ))}
                    </motion.ul>
                    {semPreco.length > 0 && (
                        <p className="rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive">
                            Sem preço vigente (produto inativo): {semPreco.map((item) => item.descricao).join(", ")}. Remova da cotação.
                        </p>
                    )}
                    <div className="flex items-center justify-between rounded-lg bg-muted/50 p-2.5 text-sm">
                        <span className="font-medium">Total</span>
                        <PriceChange before={revalidation.totalAnterior} after={revalidation.totalNovo} />
                    </div>
                    {pending && (
                        <p className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {pendingLabel}
                        </p>
                    )}
                </div>
            )}
        </ConfirmDialog>
    )
}
