"use client"

import { Controller, type UseFormReturn } from "react-hook-form"
import { Checkbox, CheckboxGroup } from "@/components/zaturno/checkbox"
import { CUSTOM_FIELD_USES, type CustomFieldUse } from "../../constants"
import type { CustomFieldData, CustomFieldInput } from "../../schemas"

const HINT: Record<CustomFieldUse, string> = {
    lista: "Coluna na lista de",
    filtro: "Filtro na lista de",
}

/** Onde o campo aparece além do cadastro: coluna e filtro da lista de clientes ou de produtos. */
export function UsageFields({ form, subject = "clientes" }: { form: UseFormReturn<CustomFieldInput, unknown, CustomFieldData>; subject?: "clientes" | "produtos" }) {
    return (
        <CheckboxGroup label="Onde usar" className="rounded-md border border-default p-3">
            <div className="grid gap-2 sm:grid-cols-2">
                {CUSTOM_FIELD_USES.map((use) => (
                    <Controller
                        key={use}
                        control={form.control}
                        name={`usos.${use}`}
                        render={({ field: input }) => (
                            <Checkbox id={`cf-uso-${use}`} label={`${HINT[use]} ${subject}`} checked={Boolean(input.value)} onCheckedChange={(checked) => input.onChange(checked === true)} />
                        )}
                    />
                ))}
            </div>
        </CheckboxGroup>
    )
}
