"use client"

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { AnimatePresence } from "framer-motion"
import { ListChecks, Plus } from "lucide-react"
import { Controller, useFieldArray } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { EmptyState } from "@/components/feedback/EmptyState"
import { FORM_GRID } from "@/components/crm/form-grid"
import { MAX_QUESTIONS } from "../../constants"
import { qualificationSchema, type QualificationQuestion } from "../../schemas"
import type { AgentAttributeDto } from "../../types"
import { SectionShell } from "./SectionShell"
import { FieldMessage } from "@/components/crm/field"
import { SortableItem } from "./SortableItem"
import { useSectionForm, type Wrapped } from "./useSectionForm"

const wrappedSchema = z.object({ itens: qualificationSchema })
const NONE = "__nenhum__"
const newId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/**
 * Aba Qualificação: o roteiro (até 10 informações). O agente obtém de forma natural, sem ordem fixa;
 * só recomenda com as obrigatórias. A informação ligada a um atributo filtra o catálogo.
 */
export function QualificationSection({ saved, attributes, onDirtyChange }: { saved: QualificationQuestion[]; attributes: AgentAttributeDto[]; onDirtyChange: (dirty: boolean) => void }) {
    const wrapped = useMemo<Wrapped<QualificationQuestion>>(() => ({ itens: saved }), [saved])
    const { form, dirty, pending, undo, submit } = useSectionForm<Wrapped<QualificationQuestion>>("qualificacao", zodResolver(wrappedSchema) as never, wrapped, onDirtyChange, {
        toSection: (values) => values.itens,
        fromSection: (value) => ({ itens: value as QualificationQuestion[] }),
    })
    const { fields, append, remove, move } = useFieldArray({ control: form.control, name: "itens", keyName: "key" })
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const usable = attributes.filter((attr) => !attr.interno)
    const errors = form.formState.errors.itens

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        const from = fields.findIndex((field) => field.key === active.id)
        const to = fields.findIndex((field) => field.key === over.id)
        if (from >= 0 && to >= 0) move(from, to)
    }
    return (
        <SectionShell title="Qualificação" description={`O que o agente precisa descobrir do cliente antes de recomendar (até ${MAX_QUESTIONS}), escrito como informação a obter — ex.: "Qual produto o cliente procura". O que a empresa vende vai em Assuntos e passagem › Assuntos permitidos. Arraste para mudar a prioridade.`} dirty={dirty} pending={pending} onUndo={undo} onSave={() => void submit()}>
            {fields.length === 0 ? (
                <EmptyState icon={ListChecks} title="Nenhuma pergunta" description="Adicione ao menos uma informação para poder ligar o agente." className="py-6" />
            ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                    <SortableContext items={fields.map((field) => field.key)} strategy={verticalListSortingStrategy}>
                        <ul className="space-y-2" aria-label="Roteiro de qualificação">
                            <AnimatePresence initial={false}>
                                {fields.map((field, index) => (
                                    <SortableItem key={field.key} id={field.key} label={field.informacao || `pergunta ${index + 1}`} onRemove={() => remove(index)}>
                                        <div className={FORM_GRID}>
                                            <div className="space-y-1 sm:col-span-2">
                                                <Input aria-invalid={Boolean(errors?.[index]?.informacao?.message)} aria-label="Informação a obter" placeholder="Ex.: Qual produto o cliente procura" {...form.register(`itens.${index}.informacao`)} />
                                                <FieldMessage message={errors?.[index]?.informacao?.message} />
                                            </div>
                                            <Controller
                                                control={form.control}
                                                name={`itens.${index}.atributo`}
                                                render={({ field: input }) => (
                                                    <Select value={input.value ?? NONE} onValueChange={(value) => input.onChange(value === NONE ? null : value)}>
                                                        <SelectTrigger aria-label="Atributo do produto">
                                                            <SelectValue placeholder="Atributo do produto" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value={NONE}>Sem atributo (só contexto)</SelectItem>
                                                            {usable.map((attr) => (
                                                                <SelectItem key={attr.chave} value={attr.chave}>
                                                                    {attr.rotulo}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                )}
                                            />
                                            <label className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                                                Obrigatória para recomendar
                                                <Controller control={form.control} name={`itens.${index}.obrigatoria`} render={({ field: input }) => <Switch checked={input.value} onCheckedChange={input.onChange} aria-label="Obrigatória" />} />
                                            </label>
                                        </div>
                                    </SortableItem>
                                ))}
                            </AnimatePresence>
                        </ul>
                    </SortableContext>
                </DndContext>
            )}
            <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={fields.length >= MAX_QUESTIONS} onClick={() => append({ id: newId(), informacao: "", obrigatoria: false, atributo: null })}>
                <Plus className="h-4 w-4" aria-hidden /> Adicionar informação
            </Button>
        </SectionShell>
    )
}
