"use client"

import { Controller, type UseFormReturn } from "react-hook-form"
import { OptionTabs } from "@/components/crm/option-tabs"
import { CUSTOM_FIELD_DECIMALS, CUSTOM_FIELD_DECIMALS_LABEL, DEFAULT_DECIMALS, type CustomFieldDecimals } from "../../constants"
import type { CustomFieldData, CustomFieldInput } from "../../schemas"
import { Field } from "@/components/crm/field"

interface DecimalsFieldProps {
    form: UseFormReturn<CustomFieldInput, unknown, CustomFieldData>
}

const OPTIONS = CUSTOM_FIELD_DECIMALS.map((value) => ({ value, label: CUSTOM_FIELD_DECIMALS_LABEL[value] }))

/** Casas decimais de um campo Número (GO-DEV-764): inteiro (padrão) ou decimal até 2 casas. */
export function DecimalsField({ form }: DecimalsFieldProps) {
    return (
        <Field label="Casas decimais" id="cf-casas-decimais" hint="Inteiro não aceita vírgula. Decimal aceita até 2 casas. Nenhum dos dois aceita valor negativo.">
            <Controller
                control={form.control}
                name="casasDecimais"
                render={({ field }) => (
                    <OptionTabs<CustomFieldDecimals>
                        id="cf-casas-decimais"
                        aria-label="Casas decimais"
                        className="w-full"
                        value={field.value ?? DEFAULT_DECIMALS}
                        onChange={(value) => field.onChange(value)}
                        options={OPTIONS}
                    />
                )}
            />
        </Field>
    )
}
