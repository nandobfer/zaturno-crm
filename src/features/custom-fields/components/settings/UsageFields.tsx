"use client"

import { Controller, type UseFormReturn } from "react-hook-form"
import { Checkbox, CheckboxGroup } from "@/components/zaturno/checkbox"
import { CUSTOM_FIELD_USES, CUSTOM_FIELD_USE_LABEL, usoDisponivel, type CustomFieldEntity, type CustomFieldUse } from "../../constants"
import type { CustomFieldData, CustomFieldInput } from "../../schemas"

/** Usos da lista (coluna e filtro): o texto acompanha a lista da entidade ("de clientes", "de produtos"). */
const LIST_HINT: Partial<Record<CustomFieldUse, string>> = {
    lista: "Coluna na lista de",
    filtro: "Filtro na lista de",
}

const labelOf = (use: CustomFieldUse, subject: string) => (LIST_HINT[use] ? `${LIST_HINT[use]} ${subject}` : CUSTOM_FIELD_USE_LABEL[use])

/**
 * Onde o campo aparece além do cadastro: coluna e filtro da lista de clientes ou de produtos e, só
 * em campo de cliente, o card do kanban do funil.
 */
export function UsageFields({
    form,
    subject = "clientes",
    entidade = "clientes",
}: {
    form: UseFormReturn<CustomFieldInput, unknown, CustomFieldData>
    subject?: "clientes" | "produtos"
    entidade?: CustomFieldEntity
}) {
    const uses = CUSTOM_FIELD_USES.filter((use) => usoDisponivel(use, entidade))
    return (
        <CheckboxGroup label="Onde usar" className="rounded-md border border-default p-3">
            <div className="grid gap-2 sm:grid-cols-2">
                {uses.map((use) => (
                    <Controller
                        key={use}
                        control={form.control}
                        name={`usos.${use}`}
                        render={({ field: input }) => (
                            <Checkbox id={`cf-uso-${use}`} label={labelOf(use, subject)} checked={Boolean(input.value)} onCheckedChange={(checked) => input.onChange(checked === true)} />
                        )}
                    />
                ))}
            </div>
        </CheckboxGroup>
    )
}
