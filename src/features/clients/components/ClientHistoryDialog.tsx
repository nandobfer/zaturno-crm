"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { History } from "lucide-react"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer, listItem } from "@/components/motion/presets"
import { useClientHistory } from "../hooks/useClients"
import type { ClientHistoryEntryDto } from "../types"

function HistoryEntry({ entry }: { entry: ClientHistoryEntryDto }) {
    return (
        <motion.li variants={listItem} className="space-y-1.5 rounded-lg border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <p className="text-sm font-medium">{entry.titulo}</p>
                <p className="text-xs text-muted-foreground">
                    {format(new Date(entry.em), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                    {entry.por ? ` · ${entry.por}` : ""}
                </p>
            </div>
            {entry.alteracoes.length > 0 && (
                <ul className="space-y-0.5 text-xs">
                    {entry.alteracoes.map((change) => (
                        <li key={change.campo} className="break-words">
                            <span className="text-muted-foreground">{change.campo}: </span>
                            {change.de !== null && <span className="text-muted-foreground line-through">{change.de}</span>}
                            {change.de !== null && " → "}
                            <span className="font-medium">{change.para ?? "—"}</span>
                        </li>
                    ))}
                </ul>
            )}
            {entry.motivo && <p className="rounded-md bg-muted/60 px-2.5 py-1.5 text-xs">Motivo: “{entry.motivo}”</p>}
        </motion.li>
    )
}

interface ClientHistoryDialogProps {
    clientId: string
    clientName: string
    open: boolean
    onOpenChange: (open: boolean) => void
}

/** "Histórico de alterações": troca de filial (com o motivo), cadastro, dados, opt-out e contatos, do mais recente ao mais antigo. */
export function ClientHistoryDialog({ clientId, clientName, open, onOpenChange }: ClientHistoryDialogProps) {
    const history = useClientHistory(clientId, open)
    const entries = history.data ?? []

    return (
        <Modal open={open} onOpenChange={onOpenChange} icon={History} title="Histórico de alterações" description={clientName} className="max-h-[85vh] max-w-xl">
            <div className="pb-300">
                {history.isLoading ? (
                    <div className="space-y-3" aria-busy="true">
                        <Skeleton shape="rect" height="4rem" />
                        <Skeleton shape="rect" height="4rem" />
                        <Skeleton shape="rect" height="4rem" />
                    </div>
                ) : history.isError ? (
                    <ErrorState onRetry={() => void history.refetch()} />
                ) : entries.length === 0 ? (
                    <EmptyState icon={History} title="Nenhuma alteração registrada" description="As alterações feitas no cliente e nos contatos aparecem aqui." className="py-8" />
                ) : (
                    <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-2">
                        {entries.map((entry) => (
                            <HistoryEntry key={entry.id} entry={entry} />
                        ))}
                    </motion.ul>
                )}
            </div>
        </Modal>
    )
}
