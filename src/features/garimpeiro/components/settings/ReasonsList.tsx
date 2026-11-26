"use client"

import { useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Archive, ArchiveRestore, MessageSquareWarning } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { IconAction } from "@/components/crm/icon-action"
import { VirtualStack } from "@/components/crm/virtual-stack"
import { REASONS_LIST_MAX } from "../../constants"
import { cn } from "@/lib/utils"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useArchiveReason, useGarimpeiroReasons } from "../../hooks/useGarimpeiro"
import type { GarimpeiroReasonDto } from "../../types"

/**
 * Motivos de desqualificação da empresa (ZC-50): a fonte que o agente consulta para não trazer empresas parecidas.
 * Arquivar tira o motivo do agente, mas não devolve as empresas já barradas (confirmação explícita).
 */
export function ReasonsList({ canEdit }: { canEdit: boolean }) {
    const query = useGarimpeiroReasons()
    const archive = useArchiveReason()
    const [confirm, setConfirm] = useState<GarimpeiroReasonDto | null>(null)
    const reasons = query.data ?? []
    const scrollRef = useRef<HTMLDivElement>(null)

    return (
        <Card icon={<MessageSquareWarning />} title="Motivos de desqualificação" description="Nascem quando alguém desqualifica um lead. O agente reescreve e une os parecidos; o texto original fica guardado." {...guideTarget("garimpeiro.motivos")}>
            {query.isLoading ? (
                <Skeleton shape="rect" height="8rem" />
            ) : query.isError ? (
                <ErrorState title="Não foi possível carregar os motivos" onRetry={() => void query.refetch()} />
            ) : reasons.length === 0 ? (
                <EmptyState icon="ban" title="Nenhum motivo ainda" description="Desqualifique no funil um lead trazido pelo Agente Garimpeiro para ensinar o que não serve." />
            ) : (
                <div className="space-y-2">
                    {reasons.length >= REASONS_LIST_MAX && (
                        <p className="text-xs text-subtle" data-testid="garimpeiro-reasons-cut">
                            Mostrando {REASONS_LIST_MAX} motivos (os ativos primeiro e os mais recentes). Arquive os que não servem mais para ver os demais.
                        </p>
                    )}
                    <div ref={scrollRef} className="max-h-[28rem] overflow-y-auto">
                    <AnimatePresence initial={false}>
                        <VirtualStack count={reasons.length} scrollRef={scrollRef} estimateSize={88} getKey={(index) => reasons[index]!.id} renderItem={(index) => { const reason = reasons[index]!; return (
                            <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className={cn("mb-2 flex items-start gap-3 rounded-md border p-3", reason.arquivado && "opacity-60")} data-testid="garimpeiro-reason">
                                <div className="min-w-0 flex-1 space-y-1">
                                    <p className="text-sm">{reason.texto}</p>
                                    <p className="flex flex-wrap items-center gap-2 text-xs text-subtle">
                                        <Lozenge appearance={reason.origem === "agente" ? "discovery" : "neutral"}>{reason.origem === "agente" ? "Redigido pelo agente" : "Texto da pessoa"}</Lozenge>
                                        {reason.autor && <span>por {reason.autor}</span>}
                                        <span>
                                            {reason.barradas} {reason.barradas === 1 ? "empresa barrada" : "empresas barradas"}
                                        </span>
                                        {reason.arquivado && <span>· arquivado</span>}
                                    </p>
                                    {reason.textoOriginal && <p className="text-xs text-subtle">Original: {reason.textoOriginal}</p>}
                                </div>
                                {canEdit && <IconAction icon={reason.arquivado ? ArchiveRestore : Archive} label={reason.arquivado ? "Reativar motivo" : "Arquivar motivo"} onClick={() => setConfirm(reason)} />}
                            </motion.div>
                        ) }} />
                    </AnimatePresence>
                    </div>
                </div>
            )}
            <ConfirmDialog
                open={confirm !== null}
                onOpenChange={(open) => !open && setConfirm(null)}
                title={confirm?.arquivado ? "Reativar o motivo?" : "Arquivar o motivo?"}
                description={confirm?.arquivado ? "O agente volta a evitar empresas parecidas com este motivo." : "O agente deixa de usar este motivo nas próximas execuções. As empresas que ele já barrou continuam barradas."}
                confirmLabel={confirm?.arquivado ? "Reativar" : "Arquivar"}
                onConfirm={() => {
                    if (confirm) archive.mutate({ id: confirm.id, arquivado: !confirm.arquivado })
                    setConfirm(null)
                }}
            />
        </Card>
    )
}
