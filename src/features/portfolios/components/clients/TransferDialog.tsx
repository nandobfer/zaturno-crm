"use client"

import { useEffect } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Info, Loader2 } from "lucide-react"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useTransferPreview } from "../../hooks/usePortfolioMutations"
import { transferHeadline, transferLeftOutText } from "../../utils/transfer-summary"

export interface TransferTarget {
    clientIds: string[]
    paraId: string
    paraNome: string | null
}

interface TransferDialogProps {
    target: TransferTarget | null
    pending: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: (target: TransferTarget) => void
}

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Confirmação da transferência em lote (issue #88): "{n} clientes saem de {nome} e vão para {nome}" (ou
 * "{n} clientes vão para {nome}" com vários vendedores) e quantos ficam de fora pela filial.
 */
export function TransferDialog({ target, pending, onOpenChange, onConfirm }: TransferDialogProps) {
    const preview = useTransferPreview()
    const { mutate, reset } = preview
    useEffect(() => {
        if (target) mutate({ clientIds: target.clientIds, paraId: target.paraId })
        else reset()
    }, [target, mutate, reset])

    const data = preview.data
    const nome = data?.paraNome ?? target?.paraNome ?? "o vendedor"
    const leftOut = data ? transferLeftOutText(data.foraDaFilial, nome) : null
    const nothing = data ? data.elegiveis === 0 : false

    return (
        <ConfirmDialog
            open={target !== null}
            onOpenChange={onOpenChange}
            title={`Transferir para ${nome}`}
            confirmLabel={nothing ? "Nada a transferir" : "Transferir"}
            pending={pending}
            onConfirm={() => target && !nothing && data && onConfirm(target)}
        >
            <AnimatePresence mode="wait" initial={false}>
                {!data ? (
                    <motion.p key="loading" {...fade} className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Conferindo os clientes selecionados…
                    </motion.p>
                ) : (
                    <motion.div key="ready" {...fade} className="space-y-2 text-sm">
                        <p className="font-medium">{nothing ? `Nenhum cliente selecionado pode ir para ${nome}.` : transferHeadline({ elegiveis: data.elegiveis, origens: data.origens, paraNome: nome })}</p>
                        {leftOut && <p className="text-amber-700 dark:text-amber-400">{leftOut}.</p>}
                        {data.jaDoDestino > 0 && <p className="text-muted-foreground">{data.jaDoDestino === 1 ? "1 cliente já é" : `${data.jaDoDestino} clientes já são`} de {nome}.</p>}
                        {!nothing && (
                            <p className="flex gap-2 rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                As conversas e os leads em andamento desses clientes também vão para {nome}. Cada troca entra no Histórico da carteira.
                            </p>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </ConfirmDialog>
    )
}
