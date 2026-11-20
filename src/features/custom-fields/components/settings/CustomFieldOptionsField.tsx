"use client"

import { ChipInput } from "@/components/crm/chip-input"
import { CUSTOM_FIELD_LIMITS } from "../../constants"
import { Field } from "@/components/crm/field"

interface CustomFieldOptionsFieldProps {
    value: string[]
    onChange: (value: string[]) => void
    /** Opções já gravadas (edição): ficam fixas, só dá para acrescentar. */
    existing: string[]
    error?: string
}

/** Opções de um campo de lista: as atuais fixas (edição) e as novas como chips. */
export function CustomFieldOptionsField({ value, onChange, existing, error }: CustomFieldOptionsFieldProps) {
    const added = value.filter((option) => !existing.includes(option))
    return (
        <Field label="Opções" id="cf-opcoes" error={error} hint={existing.length ? "As opções atuais ficam: só dá para acrescentar." : "Enter ou vírgula adiciona; colar uma lista separa."}>
            {existing.length > 0 && (
                <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Opções atuais">
                    {existing.map((option) => (
                        <li key={option} className="rounded-full border bg-muted px-2.5 py-0.5 text-xs">
                            {option}
                        </li>
                    ))}
                </ul>
            )}
            <ChipInput id="cf-opcoes" value={added} onChange={(next) => onChange([...existing, ...next])} placeholder="Digite uma opção" max={CUSTOM_FIELD_LIMITS.opcoes - existing.length} />
        </Field>
    )
}
