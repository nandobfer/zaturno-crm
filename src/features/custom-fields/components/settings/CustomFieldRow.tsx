"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { motion } from "framer-motion"
import { Archive, ArchiveRestore, GripVertical, Lock, Pencil } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { CUSTOM_FIELD_TYPE_LABEL, LIST_TYPES } from "../../constants"
import type { CustomFieldDto } from "../../types"

interface CustomFieldRowProps {
    field: CustomFieldDto
    fonte: string | null
    canManage: boolean
    onEdit: () => void
    onArchive: () => void
    busy: boolean
}

/** Linha de um campo: arrastável pela alça (quem gerencia), com tipo, quem preenche e as ações. */
export function CustomFieldRow({ field, fonte, canManage, onEdit, onArchive, busy }: CustomFieldRowProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field.id, disabled: !canManage || field.arquivado })
    const tipo = LIST_TYPES.includes(field.tipo) ? `${CUSTOM_FIELD_TYPE_LABEL[field.tipo]} · ${field.opcoes.length} opç${field.opcoes.length === 1 ? "ão" : "ões"}` : CUSTOM_FIELD_TYPE_LABEL[field.tipo]

    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="list-none">
            <div
                ref={setNodeRef}
                style={{ transform: CSS.Transform.toString(transform), transition: transition }}
                className={cn("flex items-center gap-3 px-2 py-2.5", isDragging && "relative z-10 rounded-md bg-background shadow-lg ring-2 ring-primary/40", field.arquivado && "opacity-70")}
            >
                {canManage && !field.arquivado ? (
                    <button type="button" className="cursor-grab rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing" aria-label={`Mover ${field.rotulo}`} {...attributes} {...listeners}>
                        <GripVertical className="h-4 w-4" aria-hidden />
                    </button>
                ) : (
                    <span className="w-6" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                        {field.rotulo}
                        {field.obrigatorio && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Obrigatório</span>}
                        {field.interno && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground" title="Nunca vai ao Agente Atendente">
                                <Lock className="h-3 w-3" aria-hidden /> Interno
                            </span>
                        )}
                        {field.grupo && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{field.grupo}</span>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span className="font-mono">{field.chave}</span>
                        <span aria-hidden>·</span>
                        <span>{tipo}</span>
                        <span aria-hidden>·</span>
                        {field.preenchidoPor === "fonte" ? (
                            <span className="inline-flex items-center gap-1">
                                <Lock className="h-3 w-3" aria-hidden />
                                Preenchido pela fonte{fonte ? ` (${fonte}${field.colunaFonte ? ` · coluna ${field.colunaFonte}` : ""})` : ""}
                            </span>
                        ) : (
                            <span>Preenchido pelas pessoas</span>
                        )}
                    </p>
                </div>
                {canManage && (
                    <div className="flex shrink-0 items-center gap-1">
                        {!field.arquivado && <IconAction icon={Pencil} label="Editar campo" onClick={onEdit} />}
                        <IconAction icon={field.arquivado ? ArchiveRestore : Archive} label={field.arquivado ? "Restaurar campo" : "Arquivar campo"} onClick={onArchive} busy={busy} />
                    </div>
                )}
            </div>
        </motion.li>
    )
}
