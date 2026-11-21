"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { motion } from "framer-motion"
import { Copy, ExternalLink, GripVertical, Phone, Reply, Trash2, type LucideIcon } from "lucide-react"
import { Controller, useWatch } from "react-hook-form"
import { FORM_GRID_COMPACT } from "@/components/crm/form-grid"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { TEMPLATE_LIMITS, type TemplateButtonType } from "../../../schemas/whatsapp-template.schema"
import { BUTTON_TYPE_LABEL } from "../../../utils/template-format"
import { variableTokens } from "../../../utils/template-variables"
import { CharCount, useTemplateForm } from "./FormSection"
import { FieldMessage } from "@/components/crm/field"

export const BUTTON_ICON: Record<TemplateButtonType, LucideIcon> = { QUICK_REPLY: Reply, URL: ExternalLink, PHONE_NUMBER: Phone, COPY_CODE: Copy }

type ButtonField = "text" | "url" | "urlExample" | "phoneNumber" | "example"

interface ButtonEditorProps {
    id: string
    index: number
    type: TemplateButtonType
    onRemove: () => void
    disabled: boolean
}

/** Um botão do template, arrastável pela alça; os campos mudam conforme o tipo. */
export function ButtonEditor({ id, index, type, onRemove, disabled }: ButtonEditorProps) {
    const { control, formState } = useTemplateForm()
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
    const errors = formState.errors.buttons?.[index]
    const url = useWatch({ control, name: `buttons.${index}.url` }) ?? ""
    const Icon = BUTTON_ICON[type]

    const field = (name: ButtonField, label: string, placeholder: string, max?: number) => (
        <Controller
            control={control}
            name={`buttons.${index}.${name}`}
            render={({ field: input }) => (
                <div className="space-y-1">
                    <div className="flex items-center justify-between">
                        <Label htmlFor={`button-${id}-${name}`} className="text-xs">
                            {label}
                        </Label>
                        {max && <CharCount value={input.value ?? ""} max={max} />}
                    </div>
                    <Input
                        id={`button-${id}-${name}`}
                        value={input.value ?? ""}
                        onChange={input.onChange}
                        onBlur={input.onBlur}
                        disabled={disabled}
                        placeholder={placeholder}
                        className="h-9"
                        aria-invalid={Boolean(errors?.[name]) || undefined}
                    />
                    <FieldMessage message={errors?.[name]?.message} />
                </div>
            )}
        />
    )

    return (
        <motion.li
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            transition={{ duration: 0.18 }}
            className="list-none"
        >
            <div
                ref={setNodeRef}
                style={{ transform: CSS.Transform.toString(transform), transition }}
                className={cn("flex gap-2 rounded-md border bg-background p-2.5", isDragging && "relative z-10 shadow-lg ring-2 ring-primary/40")}
            >
                <button
                    type="button"
                    className="mt-0.5 flex h-7 w-5 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted active:cursor-grabbing disabled:cursor-default"
                    aria-label={`Reordenar o botão ${index + 1}`}
                    disabled={disabled}
                    {...attributes}
                    {...listeners}
                >
                    <GripVertical className="h-4 w-4" aria-hidden />
                </button>
                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                            <Icon className="h-3.5 w-3.5 text-primary" aria-hidden /> {BUTTON_TYPE_LABEL[type]}
                        </span>
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={onRemove} disabled={disabled} aria-label={`Remover o botão ${index + 1}`}>
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                    </div>
                    <div className={FORM_GRID_COMPACT}>
                        {type !== "COPY_CODE" && field("text", "Texto do botão", type === "QUICK_REPLY" ? "ex.: Quero saber mais" : "ex.: Ver cotação", TEMPLATE_LIMITS.buttonText)}
                        {type === "URL" && field("url", "Endereço", "https://site.com.br/pedido/{{1}}")}
                        {type === "URL" && variableTokens(url).length > 0 && field("urlExample", "Endereço completo de exemplo", "https://site.com.br/pedido/123")}
                        {type === "PHONE_NUMBER" && field("phoneNumber", "Telefone", "+5541999999999")}
                        {type === "COPY_CODE" && field("example", "Código de exemplo", "ex.: CUPOM10", TEMPLATE_LIMITS.copyCode)}
                    </div>
                </div>
            </div>
        </motion.li>
    )
}
