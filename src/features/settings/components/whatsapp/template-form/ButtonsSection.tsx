"use client"

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { AnimatePresence } from "framer-motion"
import { MousePointerClick, Plus } from "lucide-react"
import { useFieldArray } from "react-hook-form"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { BUTTON_TYPES, TEMPLATE_LIMITS, type TemplateButtonType } from "../../../schemas/whatsapp-template.schema"
import { BUTTON_TYPE_LABEL } from "../../../utils/template-format"
import { newButtonId } from "./template-form-mapping"
import { BUTTON_ICON, ButtonEditor } from "./ButtonEditor"
import { FormSection, useTemplateForm } from "./FormSection"
import { FieldMessage } from "@/components/crm/field"

const TYPE_LIMIT: Partial<Record<TemplateButtonType, number>> = {
    URL: TEMPLATE_LIMITS.urlButtons,
    PHONE_NUMBER: TEMPLATE_LIMITS.phoneButtons,
    COPY_CODE: TEMPLATE_LIMITS.copyCodeButtons,
}

/** Posição de um botão novo mantendo as respostas rápidas juntas (regra da Meta). */
export function insertIndex(types: readonly TemplateButtonType[], type: TemplateButtonType): number {
    const matches = types.map((item, index) => ((item === "QUICK_REPLY") === (type === "QUICK_REPLY") ? index : -1)).filter((index) => index >= 0)
    return matches.length ? matches[matches.length - 1]! + 1 : types.length
}

/** Botões opcionais (até 10), reordenáveis por arrastar, com os limites por tipo da Meta. */
export function ButtonsSection({ disabled }: { disabled: boolean }) {
    const { control, formState } = useTemplateForm()
    const { fields, insert, remove, move } = useFieldArray({ control, name: "buttons" })
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const types = fields.map((field) => field.type as TemplateButtonType)
    const full = fields.length >= TEMPLATE_LIMITS.buttons
    const rootError = formState.errors.buttons?.message ?? formState.errors.buttons?.root?.message

    const add = (type: TemplateButtonType) =>
        insert(insertIndex(types, type), { id: newButtonId(), type, text: "", url: "", urlExample: "", phoneNumber: "", example: "" }, { shouldFocus: false })

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        const from = fields.findIndex((field) => field.id === active.id)
        const to = fields.findIndex((field) => field.id === over.id)
        if (from >= 0 && to >= 0) move(from, to)
    }

    return (
        <FormSection
            icon={MousePointerClick}
            title="Botões"
            optional
            description={`Até ${TEMPLATE_LIMITS.buttons}. Arraste para reordenar; respostas rápidas ficam juntas.`}
            action={
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button type="button" size="sm" variant="outline" disabled={disabled || full}>
                            <Plus className="h-3.5 w-3.5" aria-hidden /> Adicionar botão
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        {BUTTON_TYPES.map((type) => {
                            const Icon = BUTTON_ICON[type]
                            const limit = TYPE_LIMIT[type]
                            const reached = limit !== undefined && types.filter((item) => item === type).length >= limit
                            return (
                                <DropdownMenuItem key={type} disabled={reached} onSelect={() => add(type)}>
                                    <Icon className="mr-2 h-3.5 w-3.5" aria-hidden />
                                    {BUTTON_TYPE_LABEL[type]}
                                    {reached && <span className="ml-auto pl-3 text-[11px] text-muted-foreground">limite</span>}
                                </DropdownMenuItem>
                            )
                        })}
                    </DropdownMenuContent>
                </DropdownMenu>
            }
        >
            {fields.length === 0 ? (
                <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">Sem botões. Use &quot;Adicionar botão&quot; para respostas rápidas, site, telefone ou cupom.</p>
            ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                    <SortableContext items={fields.map((field) => field.id)} strategy={verticalListSortingStrategy}>
                        <ul className="space-y-2" aria-label="Botões do template">
                            <AnimatePresence initial={false}>
                                {fields.map((field, index) => (
                                    <ButtonEditor key={field.id} id={field.id} index={index} type={field.type as TemplateButtonType} onRemove={() => remove(index)} disabled={disabled} />
                                ))}
                            </AnimatePresence>
                        </ul>
                    </SortableContext>
                </DndContext>
            )}
            <FieldMessage message={rootError} />
        </FormSection>
    )
}
