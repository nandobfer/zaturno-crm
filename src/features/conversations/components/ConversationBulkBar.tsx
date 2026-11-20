"use client"

import { useState } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { CheckCheck, Loader2 } from "lucide-react"
import { BulkActionBar } from "@/components/bulk/BulkActionBar"
import { Button } from "@/components/ui/button"
import { useBulkAssignConversations } from "../hooks/useAssignConversation"
import type { AssignableSellerDto } from "../types"
import { AssignableSellerPicker } from "./AssignableSellerPicker"

interface ConversationBulkBarProps {
    ids: string[]
    /** Nome de cada conversa carregada (motivo das ignoradas no resumo). */
    names: ReadonlyMap<string, string>
    onSelectAll: () => void
    loadingAll: boolean
    onClear: () => void
    onDone: () => void
}

/**
 * Atribuir/transferir em LOTE (GO-DEV-710): "N conversas selecionadas", "Atribuir a…" (só quem é
 * elegível para todas), "Aplicar" e limpar. Cada conversa é atribuída ou transferida conforme o
 * próprio estado; o progresso aparece enquanto os blocos são enviados.
 */
export function ConversationBulkBar({ ids, names, onSelectAll, loadingAll, onClear, onDone }: ConversationBulkBarProps) {
    const reduceMotion = useReducedMotion()
    const bulk = useBulkAssignConversations()
    const [seller, setSeller] = useState<AssignableSellerDto | null>(null)
    const pending = bulk.isPending
    const progress = bulk.progress
    const ratio = progress && progress.total ? progress.done / progress.total : 0
    const apply = () => {
        if (!seller) return
        bulk.mutate(
            { conversationIds: ids, responsavelId: seller.id, responsavelNome: seller.nome, names },
            {
                onSettled: () => {
                    setSeller(null)
                    onDone()
                },
            },
        )
    }

    return (
        <BulkActionBar
            count={pending && progress ? progress.total : ids.length}
            label={{ singular: "conversa selecionada", plural: "conversas selecionadas" }}
            ariaLabel="Atribuição de conversas em lote"
            onClear={() => {
                setSeller(null)
                onClear()
            }}
            clearDisabled={pending}
            extra={
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-background hover:bg-background/10 hover:text-background" onClick={onSelectAll} disabled={loadingAll || pending}>
                    {loadingAll ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCheck aria-hidden />} Selecionar todas do filtro
                </Button>
            }
            footer={
                pending && progress ? (
                    <div className="mt-2 space-y-1" aria-live="polite">
                        <div className="h-1 overflow-hidden rounded-full bg-background/20">
                            <motion.div className="h-full rounded-full bg-background" initial={{ width: 0 }} animate={{ width: `${Math.round(ratio * 100)}%` }} transition={{ duration: reduceMotion ? 0 : 0.25 }} />
                        </div>
                        <p className="text-[11px] opacity-80">
                            Processando {progress.done} de {progress.total}…
                        </p>
                    </div>
                ) : null
            }
        >
            <AssignableSellerPicker conversationIds={ids} value={seller} onChange={setSeller} disabled={pending} variant="bar" />
            <Button size="sm" variant="secondary" disabled={!seller || pending} onClick={apply}>
                {pending && <Loader2 className="animate-spin" aria-hidden />} Aplicar
            </Button>
        </BulkActionBar>
    )
}
