"use client"

import { useState } from "react"
import { AnimatePresence, Reorder, motion, useDragControls } from "framer-motion"
import { ClipboardList, GripVertical, Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { VISIT_FIELD_TYPE_LABELS, VISIT_FORM_MAX_FIELDS } from "../../constants"
import type { VisitFormFieldData } from "../../schemas"
import { VisitFieldDialog } from "./VisitFieldDialog"

interface VisitFormBuilderProps {
    value: VisitFormFieldData[]
    onChange: (value: VisitFormFieldData[]) => void
    canEdit: boolean
    error?: string
}

function FieldRow({ field, canEdit, onEdit, onRemove }: { field: VisitFormFieldData; canEdit: boolean; onEdit: () => void; onRemove: () => void }) {
    const controls = useDragControls()
    return (
        <Reorder.Item
            value={field}
            dragListener={false}
            dragControls={controls}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="flex items-center gap-2 rounded-md border bg-card px-2 py-2"
            data-testid="visit-form-field"
        >
            {canEdit && (
                <button type="button" onPointerDown={(event) => controls.start(event)} className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing" aria-label={`Arrastar ${field.nome} para mudar a ordem`}>
                    <GripVertical className="h-4 w-4" aria-hidden />
                </button>
            )}
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{field.nome}</span>
                <span className="block truncate text-xs text-muted-foreground">
                    {VISIT_FIELD_TYPE_LABELS[field.tipo]}
                    {field.opcoes.length ? ` · ${field.opcoes.join(", ")}` : ""}
                    {field.obrigatorio ? " · Obrigatório" : ""}
                </span>
            </span>
            {canEdit && (
                <>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={onEdit} aria-label={`Editar ${field.nome}`}>
                        <Pencil className="h-4 w-4" aria-hidden />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={onRemove} aria-label={`Remover ${field.nome}`}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                </>
            )}
        </Reorder.Item>
    )
}

/**
 * Formulário da visita (issue #51): a empresa monta os campos (texto, texto longo, número, escolha, múltipla
 * escolha, sim/não e fotos), marca os obrigatórios e define a ordem arrastando. Visitas antigas guardam a
 * cópia do campo, então mudar aqui não altera o que já foi respondido.
 */
export function VisitFormBuilder({ value, onChange, canEdit, error }: VisitFormBuilderProps) {
    const [editing, setEditing] = useState<VisitFormFieldData | null | undefined>(undefined)
    const save = (field: VisitFormFieldData) => onChange(value.some((item) => item.id === field.id) ? value.map((item) => (item.id === field.id ? field : item)) : [...value, field])

    return (
        <section className="space-y-3" aria-labelledby="visita-formulario-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="visita-formulario-title" className="flex items-center gap-2 text-xs font-semibold">
                    <ClipboardList className="h-4 w-4 text-primary" aria-hidden /> Formulário da visita
                </h3>
                {canEdit && value.length < VISIT_FORM_MAX_FIELDS && (
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>
                        <Plus className="mr-1 h-4 w-4" aria-hidden /> Novo campo
                    </Button>
                )}
            </div>
            <AnimatePresence mode="wait" initial={false}>
                {value.length === 0 ? (
                    <motion.p key="vazio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                        Sem campos: o check-out pede só o resultado e as fotos.
                    </motion.p>
                ) : (
                    <motion.div key="lista" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <Reorder.Group axis="y" values={value} onReorder={canEdit ? onChange : () => undefined} className={cn("space-y-2", error && "rounded-md ring-1 ring-destructive ring-offset-2")}>
                            <AnimatePresence initial={false}>
                                {value.map((field) => (
                                    <FieldRow key={field.id} field={field} canEdit={canEdit} onEdit={() => setEditing(field)} onRemove={() => onChange(value.filter((item) => item.id !== field.id))} />
                                ))}
                            </AnimatePresence>
                        </Reorder.Group>
                    </motion.div>
                )}
            </AnimatePresence>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <VisitFieldDialog field={editing} onOpenChange={(open) => !open && setEditing(undefined)} onSave={save} />
        </section>
    )
}
