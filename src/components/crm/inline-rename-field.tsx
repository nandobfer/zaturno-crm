"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"

interface InlineRenameFieldProps {
    defaultValue: string
    /** Rótulo acessível do campo (ex.: "Nome da chave"). */
    label: string
    /** Regra do nome: o mesmo schema Zod da API (ex.: `renameAiApiKeySchema.shape.name`). */
    schema: z.ZodType<string, string>
    pending: boolean
    /** Grava; `true` fecha o campo. */
    onSave: (value: string) => Promise<boolean>
    onCancel: () => void
}

/**
 * Renomear um item em linha (portado do Opex, ZC-53). Enter salva e Esc cancela; sem `<form>`, porque
 * as telas de integração já são um formulário (chaves de API dos provedores de IA).
 */
export function InlineRenameField({ defaultValue, label, schema, pending, onSave, onCancel }: InlineRenameFieldProps) {
    const form = useForm<{ value: string }>({ resolver: zodResolver(z.object({ value: schema })), mode: "onChange", defaultValues: { value: defaultValue } })
    const error = form.formState.errors.value?.message

    const submit = form.handleSubmit(async ({ value }) => {
        if (await onSave(value)) onCancel()
    })

    return (
        <div className="relative flex items-start gap-100">
            <TextField
                autoFocus
                label={label}
                isLabelHidden
                size="sm"
                className="min-w-0 flex-1"
                error={error}
                {...form.register("value")}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        event.preventDefault()
                        event.stopPropagation()
                        onCancel()
                    }
                    if (event.key !== "Enter") return
                    event.preventDefault()
                    event.stopPropagation()
                    void submit()
                }}
            />
            <Button type="button" size="sm" appearance="primary" isLoading={pending} disabled={!form.formState.isValid} onClick={() => void submit()}>
                Salvar
            </Button>
            <Button type="button" size="sm" appearance="subtle" onClick={onCancel}>
                Cancelar
            </Button>
        </div>
    )
}
