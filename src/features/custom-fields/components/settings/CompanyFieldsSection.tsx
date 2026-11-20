"use client"

import { useState, type ReactNode } from "react"
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown, ListPlus, TextCursorInput } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/feedback/EmptyState"
import type { CustomFieldEntity } from "../../constants"
import type { CustomFieldDto } from "../../types"
import { useArchiveCustomField, useReorderCustomFields } from "../../hooks/useCustomFields"
import { CustomFieldRow } from "./CustomFieldRow"

interface CompanyFieldsSectionProps {
    entidade: CustomFieldEntity
    title: string
    description: ReactNode
    emptyDescription: string
    /** Campos da empresa (ativos e arquivados), sem os ligados à fonte. */
    fields: CustomFieldDto[]
    /** Ativos que seguem depois na ordem (os ligados à fonte, no cliente). */
    trailingIds?: string[]
    full: boolean
    fonte: string | null
    canManage: boolean
    onEdit: (field: CustomFieldDto | "novo") => void
}

/** Campos da empresa de uma entidade: criar, editar, arquivar/restaurar e ordenar arrastando (dnd-kit). */
export function CompanyFieldsSection({ entidade, title, description, emptyDescription, fields, trailingIds = [], full, fonte, canManage, onEdit }: CompanyFieldsSectionProps) {
    const reorder = useReorderCustomFields(entidade)
    const archive = useArchiveCustomField(entidade)
    const [showArchived, setShowArchived] = useState(false)
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const active = fields.filter((field) => !field.arquivado)
    const archived = fields.filter((field) => field.arquivado)
    const titleId = `campos-${entidade}-title`

    const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
        if (!over || dragged.id === over.id) return
        const ids = active.map((field) => field.id)
        reorder.mutate([...arrayMove(ids, ids.indexOf(String(dragged.id)), ids.indexOf(String(over.id))), ...trailingIds])
    }

    const row = (field: CustomFieldDto, onArchive: () => void, onRowEdit: () => void) => (
        <CustomFieldRow key={field.id} field={field} fonte={fonte} canManage={canManage} busy={archive.isPending && archive.variables?.field.id === field.id} onEdit={onRowEdit} onArchive={onArchive} />
    )

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby={titleId}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 id={titleId} className="flex items-center gap-1.5 text-sm font-semibold">
                        <TextCursorInput className="h-4 w-4 text-primary" aria-hidden />
                        {title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                </div>
                {canManage && (
                    <Button size="sm" appearance="primary" iconBefore="plus" onClick={() => onEdit("novo")} disabled={full} title={full ? "Limite atingido: arquive um campo antes" : undefined}>
                        Novo campo
                    </Button>
                )}
            </div>

            {active.length === 0 ? (
                <EmptyState icon={ListPlus} title="Nenhum campo da empresa" description={`${emptyDescription}${canManage ? ' em "Novo campo"' : ""}.`} className="py-8" />
            ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                    <SortableContext items={active.map((field) => field.id)} strategy={verticalListSortingStrategy}>
                        <ul className="mt-2 divide-y">
                            <AnimatePresence initial={false}>
                                {active.map((field) => row(field, () => archive.mutate({ field, arquivado: true }), () => onEdit(field)))}
                            </AnimatePresence>
                        </ul>
                    </SortableContext>
                </DndContext>
            )}

            {archived.length > 0 && (
                <div className="mt-3 border-t pt-3">
                    <button type="button" onClick={() => setShowArchived((value) => !value)} aria-expanded={showArchived} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                        <motion.span animate={{ rotate: showArchived ? 0 : -90 }} transition={{ duration: 0.15 }} className="inline-flex">
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                        </motion.span>
                        Arquivados ({archived.length})
                    </button>
                    <AnimatePresence initial={false}>
                        {showArchived && (
                            <motion.ul key="arquivados" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="divide-y overflow-hidden">
                                {archived.map((field) => row(field, () => archive.mutate({ field, arquivado: false }), () => undefined))}
                            </motion.ul>
                        )}
                    </AnimatePresence>
                </div>
            )}
        </section>
    )
}
