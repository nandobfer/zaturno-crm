"use client"

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { AnimatePresence } from "framer-motion"
import { Plus } from "lucide-react"
import { useFieldArray, type UseFormReturn } from "react-hook-form"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { SortableItem } from "@/features/sales-agent/components/settings/SortableItem"
import { CLIENT_DATA_FIELD_LABELS, CLIENT_DATA_FIELDS, DATA_ITEM_LABEL_MAX, type ClientDataField } from "@/features/garimpeiro/constants"
import type { GarimpeiroFeatureSettings } from "../../schemas"

const FREE = "livre"
const FIELD_OPTIONS = [{ value: FREE, label: "Dado livre (vai para as memórias da ficha)" }, ...CLIENT_DATA_FIELDS.map((campo) => ({ value: campo, label: CLIENT_DATA_FIELD_LABELS[campo] }))]

interface DataItemsEditorProps {
    form: UseFormReturn<GarimpeiroFeatureSettings>
    name: "dadosObrigatorios" | "dadosOpcionais"
    title: string
    description: string
    readOnly: boolean
}

/**
 * Lista editável de dados que o Agente Garimpeiro coleta (obrigatórios ou opcionais): adicionar, editar, remover e
 * reordenar arrastando. Cada dado preenche um campo do cadastro do cliente ou é um dado livre.
 */
export function DataItemsEditor({ form, name, title, description, readOnly }: DataItemsEditorProps) {
    const { fields, append, remove, move, update } = useFieldArray({ control: form.control, name, keyName: "key" })
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const errors = form.formState.errors[name]
    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        const from = fields.findIndex((field) => field.key === active.id)
        const to = fields.findIndex((field) => field.key === over.id)
        if (from >= 0 && to >= 0) move(from, to)
    }

    return (
        <Card title={title} description={description}>
            <div className="space-y-3">
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                    <SortableContext items={fields.map((field) => field.key)} strategy={verticalListSortingStrategy}>
                        <ul className="space-y-2" data-testid={`garimpeiro-${name}`}>
                            <AnimatePresence initial={false}>
                                {fields.map((field, index) => {
                                    const itemErrors = Array.isArray(errors) ? errors[index] : undefined
                                    return (
                                        <SortableItem key={field.key} id={field.key} label={field.rotulo || `dado ${index + 1}`} onRemove={() => !readOnly && remove(index)}>
                                            <div className={FORM_GRID}>
                                                <TextField
                                                    id={`${name}-${index}-rotulo`}
                                                    label="Dado"
                                                    maxLength={DATA_ITEM_LABEL_MAX}
                                                    error={itemErrors?.rotulo?.message}
                                                    disabled={readOnly}
                                                    {...form.register(`${name}.${index}.rotulo`)}
                                                />
                                                <Select
                                                    label="Preenche"
                                                    value={field.campo ?? FREE}
                                                    disabled={readOnly}
                                                    options={FIELD_OPTIONS}
                                                    onValueChange={(value) => {
                                                        const campo = value === FREE ? null : (value as ClientDataField)
                                                        const current = form.getValues(`${name}.${index}`)
                                                        update(index, { ...current, campo, rotulo: current.rotulo || (campo ? CLIENT_DATA_FIELD_LABELS[campo] : "") })
                                                    }}
                                                />
                                            </div>
                                        </SortableItem>
                                    )
                                })}
                            </AnimatePresence>
                        </ul>
                    </SortableContext>
                </DndContext>
                {errors && !Array.isArray(errors) && errors.message && <p className="text-xs text-danger">{errors.message}</p>}
                {!readOnly && (
                    <Button type="button" size="sm" onClick={() => append({ id: `dado-${Date.now().toString(36)}`, rotulo: "", campo: null })}>
                        <Plus className="size-4" aria-hidden /> Adicionar dado
                    </Button>
                )}
            </div>
        </Card>
    )
}
