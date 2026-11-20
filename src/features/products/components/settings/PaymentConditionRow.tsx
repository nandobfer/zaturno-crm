"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { motion } from "framer-motion"
import { Archive, ArchiveRestore, GripVertical, Lock, Pencil } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import type { PaymentConditionDto } from "../../types"

interface PaymentConditionRowProps {
    condition: PaymentConditionDto
    canManage: boolean
    busy: boolean
    onEdit: () => void
    onArchive: () => void
}

function detail(condition: PaymentConditionDto): string {
    if (condition.base) return "Preço cheio: as ofertas dão desconto sobre ele"
    if (condition.parcelas === 1) return "Preço único"
    return `${condition.parcelas} parcelas · informa ${condition.valorInformado === "parcela" ? "o valor da parcela" : "o valor total"}`
}

/** Linha de uma condição: a base fica fixa no topo (cadeado); as demais arrastam pela alça. */
export function PaymentConditionRow({ condition, canManage, busy, onEdit, onArchive }: PaymentConditionRowProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: condition.id, disabled: !canManage || condition.base || condition.arquivado })
    const draggable = canManage && !condition.base && !condition.arquivado

    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="list-none">
            <div
                ref={setNodeRef}
                style={{ transform: CSS.Transform.toString(transform), transition }}
                className={cn("flex items-center gap-3 px-2 py-2.5", isDragging && "relative z-10 rounded-md bg-background shadow-lg ring-2 ring-primary/40", condition.arquivado && "opacity-70")}
            >
                {draggable ? (
                    <button type="button" className="cursor-grab rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing" aria-label={`Mover ${condition.rotulo}`} {...attributes} {...listeners}>
                        <GripVertical className="h-4 w-4" aria-hidden />
                    </button>
                ) : (
                    <span className="flex w-6 justify-center text-muted-foreground" aria-hidden>
                        {condition.base && <Lock className="h-3.5 w-3.5" />}
                    </span>
                )}
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                        {condition.rotulo}
                        {condition.base && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Base</span>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span className="font-mono">{condition.chave}</span>
                        <span aria-hidden>·</span>
                        <span>{detail(condition)}</span>
                    </p>
                </div>
                {canManage && (
                    <div className="flex shrink-0 items-center gap-1">
                        {!condition.arquivado && <IconAction icon={Pencil} label="Editar condição" onClick={onEdit} />}
                        {!condition.base && <IconAction icon={condition.arquivado ? ArchiveRestore : Archive} label={condition.arquivado ? "Restaurar condição" : "Arquivar condição"} onClick={onArchive} busy={busy} />}
                    </div>
                )}
            </div>
        </motion.li>
    )
}
