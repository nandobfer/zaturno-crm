"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { Button } from "@/components/zaturno/button"
import { footerClasses } from "@/components/zaturno/modal"
import { TextArea } from "@/components/zaturno/textarea"
import { cn } from "@/lib/zaturno/utils"

type NoteSchema = z.ZodType<Record<string, string>, Record<string, string>>

interface CampaignNoteFormProps {
    /** Campo do texto no schema (`observacao`, `justificativa`). */
    field: string
    label: string
    /** O MESMO schema da API. */
    schema: NoteSchema
    pending: boolean
    confirmLabel: string
    placeholder?: string
    onCancel: () => void
    onConfirm: (text: string) => void
}

/** Texto obrigatório de uma ação da aprovação (devolver, autoaprovar), validado com o schema da API. */
export function CampaignNoteForm({ field, label, schema, pending, confirmLabel, placeholder, onCancel, onConfirm }: CampaignNoteFormProps) {
    const form = useForm<Record<string, string>>({ resolver: zodResolver(schema), defaultValues: { [field]: "" }, mode: "onChange" })
    const submit = form.handleSubmit((values) => onConfirm(values[field] ?? ""))
    const id = `campaign-note-${field}`
    return (
        <>
            <TextArea id={id} label={label} isRequired rows={3} placeholder={placeholder} autoFocus error={form.formState.errors[field]?.message} {...form.register(field)} />
            {/* Rodapé do modal dentro do corpo (o texto e os botões são do mesmo formulário). */}
            <div className={cn(footerClasses, "-mx-300 mt-200")}>
                <Button onClick={onCancel}>Cancelar</Button>
                <Button appearance="primary" onClick={() => void submit()} isLoading={pending}>
                    {confirmLabel}
                </Button>
            </div>
        </>
    )
}
