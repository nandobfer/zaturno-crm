"use client"

import { useState } from "react"
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { AnimatePresence, motion } from "framer-motion"
import { Archive, ArchiveRestore, GripVertical, ListChecks, Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { IconAction } from "@/components/crm/icon-action"
import { cn } from "@/lib/utils"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useCreateCriterion, useDeleteCriterion, useReorderCriteria, useUpdateCriterion } from "../../hooks/useGarimpeiro"
import type { GarimpeiroCriterionDto, GarimpeiroSettingsDto } from "../../types"
import { CriterionDialog } from "./CriterionDialog"

function CriterionRow({ item, index, canEdit, onEdit, onArchive, onDelete }: { item: GarimpeiroCriterionDto; index: number; canEdit: boolean; onEdit: () => void; onArchive: () => void; onDelete: () => void }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !canEdit })
    return (
        <motion.li layout="position" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.18 }} className="list-none">
            <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("flex items-start gap-2 rounded-md border bg-card p-3", item.arquivado && "opacity-60", isDragging && "relative z-10 shadow-lg ring-2 ring-primary/40")} data-testid="garimpeiro-criterion">
                {canEdit && (
                    <button type="button" className="mt-0.5 cursor-grab rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing" aria-label={`Mover ${item.nome}`} {...attributes} {...listeners}>
                        <GripVertical className="h-4 w-4" aria-hidden />
                    </button>
                )}
                <span className="mt-1 w-6 text-right text-xs tabular-nums text-subtle">{index + 1}.</span>
                <div className="min-w-0 flex-1">
                    <p className="font-medium">
                        {item.nome} {item.arquivado && <span className="text-xs font-normal text-subtle">(arquivado)</span>}
                    </p>
                    {item.descricao && <p className="text-xs text-subtle">{item.descricao}</p>}
                </div>
                <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-sm font-semibold tabular-nums">{item.peso} pts</span>
                {canEdit && (
                    <div className="flex shrink-0 items-center gap-1">
                        <IconAction icon={Pencil} label={`Editar ${item.nome}`} onClick={onEdit} />
                        <IconAction icon={item.arquivado ? ArchiveRestore : Archive} label={item.arquivado ? `Reativar ${item.nome}` : `Arquivar ${item.nome}`} onClick={onArchive} />
                        <IconAction icon={Trash2} label={`Excluir ${item.nome}`} tone="danger" disabledReason={item.usado ? "Já pontuou empresas: arquive para preservar o histórico" : undefined} onClick={onDelete} />
                    </div>
                )}
            </div>
        </motion.li>
    )
}

/**
 * Critérios da empresa alvo ideal (ZC-50): lista numerada e arrastável, com o total possível (animado) e a contagem
 * de ativos. Excluir só o critério que nunca pontuou; os demais são arquivados. Sem teto de critérios.
 */
export function CriteriaList({ data, canEdit }: { data: GarimpeiroSettingsDto; canEdit: boolean }) {
    const create = useCreateCriterion()
    const update = useUpdateCriterion()
    const remove = useDeleteCriterion()
    const reorder = useReorderCriteria()
    const [editing, setEditing] = useState<GarimpeiroCriterionDto | "novo" | null>(null)
    const [deleting, setDeleting] = useState<GarimpeiroCriterionDto | null>(null)
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const ids = data.criterios.map((item) => item.id)
    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        reorder.mutate(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
    }

    return (
        <Card
            icon={<ListChecks />}
            title="Empresa alvo ideal"
            description="O que faz uma empresa ser boa cliente. Cada critério atendido soma a pontuação dele."
            actions={
                <span className="text-caption text-subtle" data-testid="garimpeiro-total">
                    Total possível <AnimatedNumber value={data.totalPossivel} className="font-semibold text-default" /> · <AnimatedNumber value={data.ativos} /> {data.ativos === 1 ? "ativo" : "ativos"}
                </span>
            }
            {...guideTarget("garimpeiro.criterios")}
        >
            <div className="space-y-3">
                {data.criterios.length === 0 ? (
                    <EmptyState icon="list-checks" title="Nenhum critério ainda" description="Cadastre o que a empresa precisa ter para ser uma boa cliente (segmento, porte, região, sinais de compra)." action={canEdit ? <Button type="button" size="sm" onClick={() => setEditing("novo")}>Novo critério</Button> : undefined} />
                ) : (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                            <ul className="space-y-2">
                                <AnimatePresence initial={false}>
                                    {data.criterios.map((item, index) => (
                                        <CriterionRow
                                            key={item.id}
                                            item={item}
                                            index={index}
                                            canEdit={canEdit}
                                            onEdit={() => setEditing(item)}
                                            onArchive={() => update.mutate({ id: item.id, patch: { arquivado: !item.arquivado } })}
                                            onDelete={() => setDeleting(item)}
                                        />
                                    ))}
                                </AnimatePresence>
                            </ul>
                        </SortableContext>
                    </DndContext>
                )}
                {canEdit && data.criterios.length > 0 && (
                    <Button type="button" size="sm" onClick={() => setEditing("novo")}>
                        <Plus className="size-4" aria-hidden /> Novo critério
                    </Button>
                )}
            </div>
            <CriterionDialog
                open={editing !== null}
                criterion={editing === "novo" ? null : editing}
                pending={create.isPending || update.isPending}
                onClose={() => setEditing(null)}
                onSubmit={(input) => {
                    const done = { onSuccess: () => setEditing(null) }
                    if (editing === "novo") create.mutate(input, done)
                    else if (editing) update.mutate({ id: editing.id, patch: input }, done)
                }}
            />
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Excluir o critério?"
                description={`"${deleting?.nome ?? ""}" sai da empresa alvo ideal. Ele nunca pontuou empresas, então nada do histórico se perde.`}
                confirmLabel="Excluir"
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting.id)
                    setDeleting(null)
                }}
            />
        </Card>
    )
}
