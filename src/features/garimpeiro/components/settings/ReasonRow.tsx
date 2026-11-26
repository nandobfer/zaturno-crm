"use client"

import { motion } from "framer-motion"
import { Archive, ArchiveRestore, Pencil } from "lucide-react"
import { Lozenge } from "@/components/zaturno/lozenge"
import { IconAction } from "@/components/crm/icon-action"
import { cn } from "@/lib/utils"
import type { GarimpeiroReasonDto } from "../../types"

/** Um motivo de desqualificação: texto, origem, autor, empresas barradas e o texto original (ZC-50/ZC-52). */
export function ReasonRow({ reason, canEdit, layoutId, onEdit, onArchive }: { reason: GarimpeiroReasonDto; canEdit: boolean; layoutId?: string; onEdit: () => void; onArchive: () => void }) {
    return (
        <motion.div
            layoutId={layoutId}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className={cn("mb-2 flex items-start gap-3 rounded-md border bg-card p-3 transition-colors hover:border-input max-sm:flex-col max-sm:gap-2", reason.arquivado && "opacity-60")}
            data-testid="garimpeiro-reason"
        >
            <div className="min-w-0 flex-1 space-y-2 break-words max-sm:w-full">
                <p className="text-sm font-medium">{reason.texto}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-subtle">
                    <Lozenge appearance={reason.origem === "agente" ? "discovery" : "neutral"}>{reason.origem === "agente" ? "Redigido pelo agente" : "Texto da pessoa"}</Lozenge>
                    <Lozenge appearance={reason.barradas > 0 ? "information" : "neutral"}>
                        {`${reason.barradas} ${reason.barradas === 1 ? "empresa barrada" : "empresas barradas"}`}
                    </Lozenge>
                    {reason.arquivado && <Lozenge appearance="warning">Arquivado</Lozenge>}
                    {reason.autor && <span>por {reason.autor}</span>}
                </div>
                {reason.textoOriginal && (
                    <p className="border-l-2 pl-2 text-xs text-subtle">
                        <span className="font-medium">Original:</span> {reason.textoOriginal}
                    </p>
                )}
            </div>
            {canEdit && (
                <div className="flex shrink-0 items-center gap-1 max-sm:self-end" data-testid="garimpeiro-reason-actions">
                    <IconAction icon={Pencil} label="Editar motivo" onClick={onEdit} />
                    <IconAction icon={reason.arquivado ? ArchiveRestore : Archive} label={reason.arquivado ? "Reativar motivo" : "Arquivar motivo"} onClick={onArchive} />
                </div>
            )}
        </motion.div>
    )
}
