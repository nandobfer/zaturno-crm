"use client"

import { motion } from "framer-motion"
import { ArrowRight, History } from "lucide-react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { useClassHistory } from "../../hooks/useClientClassificador"
import { ClassificadorClassBadge } from "../ClassificadorBadges"

/** Histórico de classe do cliente: data, classe anterior e nova (nome e cor do momento da mudança). */
export function ClassHistoryDialog({ open, onOpenChange, clientId, clientName }: { open: boolean; onOpenChange: (open: boolean) => void; clientId: string; clientName: string }) {
    const query = useClassHistory(clientId, open)
    return (
        <Modal open={open} onOpenChange={onOpenChange} size="sm" icon={History} title="Histórico de classe" description={clientName}>
                {query.isLoading ? (
                    <div className="space-y-2" aria-busy="true">
                        <Skeleton shape="rect" className="h-8" />
                        <Skeleton shape="rect" className="h-8" />
                    </div>
                ) : query.isError ? (
                    <ErrorState onRetry={() => void query.refetch()} />
                ) : !query.data?.length ? (
                    <EmptyState icon={History} title="Nenhuma mudança de classe" description="A classe deste cliente não mudou desde que o Classificador foi ligado." />
                ) : (
                    <ol className="max-h-80 space-y-2 overflow-y-auto" aria-label="Mudanças de classe">
                        {query.data.map((change) => (
                            <motion.li key={change.em} variants={listItem} initial="hidden" animate="visible" className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                                <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{format(new Date(change.em), "dd/MM/yyyy", { locale: ptBR })}</span>
                                <ClassificadorClassBadge classe={change.de} size="sm" />
                                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-label="para" />
                                <ClassificadorClassBadge classe={change.para} size="sm" />
                            </motion.li>
                        ))}
                    </ol>
                )}
        </Modal>
    )
}
