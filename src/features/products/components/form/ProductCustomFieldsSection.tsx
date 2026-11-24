"use client"

import { useFormContext, type Control, type FieldErrors } from "react-hook-form"
import { TextCursorInput } from "lucide-react"
import { ClientCustomFieldsTab } from "@/features/custom-fields/components/client/ClientCustomFieldsTab"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import type { ProductFormValues } from "./product-form-resolver"

/** "Informações adicionais": os campos personalizados do produto da empresa (Configurações › Produtos). */
export function ProductCustomFieldsSection({ defs, disabled }: { defs: CustomFieldDto[]; disabled?: boolean }) {
    const { control, formState } = useFormContext<ProductFormValues>()
    if (defs.length === 0) return null
    return (
        <section className="min-w-0 rounded-md border bg-card p-6 shadow-sm" aria-labelledby="produto-adicionais">
            <h2 id="produto-adicionais" className="mb-4 flex items-center gap-1.5 text-sm font-semibold">
                <TextCursorInput className="h-4 w-4 text-primary" aria-hidden />
                Informações adicionais
            </h2>
            <fieldset disabled={disabled} className="min-w-0">
                <ClientCustomFieldsTab
                    control={control as unknown as Control<{ campos?: Record<string, unknown> }>}
                    errors={formState.errors as FieldErrors<{ campos?: Record<string, unknown> }>}
                    defs={defs}
                    lockedSource={null}
                    current={{}}
                />
            </fieldset>
        </section>
    )
}
