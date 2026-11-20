"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { TextArea } from "@/components/zaturno/textarea"
import { MEMORY_TEXT_MAX, memoryInputSchema, type MemoryInput } from "../../schemas"

interface MemoryEditorProps {
    label: string
    initial?: string
    onSave: (texto: string) => void
    onCancel: () => void
}

/** Texto livre da memória (mesmo schema da API); a IA formata e resume ao salvar. */
export function MemoryEditor({ label, initial = "", onSave, onCancel }: MemoryEditorProps) {
    const form = useForm<MemoryInput>({ resolver: zodResolver(memoryInputSchema), mode: "onChange", defaultValues: { texto: initial } })
    const texto = form.watch("texto")
    const error = form.formState.errors.texto?.message
    const submit = form.handleSubmit((values) => onSave(values.texto))
    return (
        <div className="space-y-2 rounded-lg border border-default bg-surface-sunken p-3">
            <TextArea
                id="memory-editor"
                label={label}
                rows={4}
                autoFocus
                placeholder="Escreva a instrução ou o fato que o agente deve lembrar. A IA revisa o texto e gera o resumo da lista."
                aria-invalid={Boolean(error)}
                {...form.register("texto")}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void submit()
                    if (event.key === "Escape") onCancel()
                }}
            />
            <div className="flex items-center justify-between gap-2 text-xs">
                <span className={error ? "text-danger" : "text-subtlest"}>{error ?? `${texto.length}/${MEMORY_TEXT_MAX}`}</span>
                <div className="flex gap-2">
                    <Button size="sm" appearance="subtle" iconBefore="x" onClick={onCancel}>
                        Cancelar
                    </Button>
                    <Button size="sm" appearance="primary" iconBefore="save" disabled={!form.formState.isValid || texto.trim() === initial.trim()} onClick={() => void submit()}>
                        Salvar
                    </Button>
                </div>
            </div>
        </div>
    )
}
