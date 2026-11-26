"use client"

import type { ReactNode } from "react"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { motion } from "framer-motion"
import { Archive, ArchiveRestore, GripVertical, Pencil, Trash2 } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { cn } from "@/lib/utils"
import type { GarimpeiroCriterionDto } from "../../types"

interface CriterionRowProps {
    item: GarimpeiroCriterionDto
    index: number
    canEdit: boolean
    /** Formulário aberto na lista: ninguém arrasta enquanto há rascunho. */
    dragDisabled: boolean
    /** Formulário inline no lugar da linha (editar), mantendo número e posição. */
    editor?: ReactNode
    /** Consolidação do formulário de criação no item real (ZC-52). */
    layoutId?: string
    onEdit: () => void
    onArchive: () => void
    onDelete: () => void
}

/** Linha numerada e arrastável de um critério da empresa alvo ideal (ZC-50); vira o formulário inline ao editar. */
export function CriterionRow({ item, index, canEdit, dragDisabled, editor, layoutId, onEdit, onArchive, onDelete }: CriterionRowProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !canEdit || dragDisabled || Boolean(editor) })
    return (
        <motion.li layout="position" layoutId={layoutId} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.18 }} className="list-none">
            <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}>
                {editor ?? (
                    <div className={cn("flex items-start gap-2 rounded-md border bg-card p-3 transition-colors hover:border-input max-sm:flex-wrap", item.arquivado && "opacity-60", isDragging && "relative z-10 shadow-lg ring-2 ring-primary/40")} data-testid="garimpeiro-criterion">
                        {canEdit && (
                            <button type="button" disabled={dragDisabled} className="mt-0.5 cursor-grab touch-none rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Mover ${item.nome}`} {...attributes} {...listeners}>
                                <GripVertical className="h-4 w-4" aria-hidden />
                            </button>
                        )}
                        <span className="mt-1 w-6 text-right text-xs tabular-nums text-subtle">{index + 1}.</span>
                        <div className="min-w-0 flex-1 break-words">
                            <p className="font-medium">
                                {item.nome} {item.arquivado && <span className="text-xs font-normal text-subtle">(arquivado)</span>}
                            </p>
                            {item.descricao && <p className="text-xs text-subtle">{item.descricao}</p>}
                        </div>
                        {/* No celular, pontos e ações descem para uma linha própria, alinhada sob o texto (ZC-57). */}
                        <div className={cn("flex shrink-0 items-start gap-2 max-sm:w-full max-sm:items-center max-sm:justify-between", canEdit ? "max-sm:pl-16" : "max-sm:pl-8")} data-testid="garimpeiro-criterion-meta">
                            <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-sm font-semibold tabular-nums">{item.peso} pts</span>
                            {canEdit && (
                                <div className="flex shrink-0 items-center gap-1">
                                    <IconAction icon={Pencil} label={`Editar ${item.nome}`} onClick={onEdit} />
                                    <IconAction icon={item.arquivado ? ArchiveRestore : Archive} label={item.arquivado ? `Reativar ${item.nome}` : `Arquivar ${item.nome}`} onClick={onArchive} />
                                    <IconAction icon={Trash2} label={`Excluir ${item.nome}`} tone="danger" disabledReason={item.usado ? "Já pontuou empresas: arquive para preservar o histórico" : undefined} onClick={onDelete} />
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </motion.li>
    )
}
