"use client"

import { Lock } from "lucide-react"
import { Controller, type Control, type FieldErrors } from "react-hook-form"
import { FORM_GRID } from "@/components/crm/form-grid"
import type { CustomFieldDto, CustomFieldValues } from "../../types"
import { formatCustomFieldValue } from "../../utils/format"
import { Field } from "@/components/crm/field"
import { CustomFieldControl, hasOwnLabel } from "./CustomFieldControl"

interface ClientCustomFieldsTabProps {
    /** Formulário de cliente (só o pedaço `campos` é usado). */
    control: Control<{ campos?: Record<string, unknown> }>
    errors: FieldErrors<{ campos?: Record<string, unknown> }>
    /** Campos ativos da empresa, na ordem. */
    defs: CustomFieldDto[]
    /** Fonte dona quando o cliente veio dela: os campos "da fonte" ficam só para leitura. */
    lockedSource: string | null
    /** Valores gravados (para mostrar os travados). */
    current: CustomFieldValues
}

/** Aba "Adicionais" do formulário de cliente: um campo por campo personalizado da empresa. */
export function ClientCustomFieldsTab({ control, errors, defs, lockedSource, current }: ClientCustomFieldsTabProps) {
    const fieldErrors = (errors.campos ?? {}) as Record<string, { message?: string } | undefined>
    return (
        <div className={FORM_GRID}>
            {defs.map((def) => {
                const id = `cliente-campo-${def.chave}`
                const label = (
                    <>
                        {def.rotulo}
                        {def.obrigatorio && <span className="text-destructive"> *</span>}
                    </>
                )
                if (lockedSource && def.preenchidoPor === "fonte") {
                    return (
                        <Field key={def.chave} label={label} id={id} hint={`Vem do ${lockedSource}: atualizado pela fonte.`}>
                            <p id={id} className="flex min-h-10 items-center gap-2 rounded-md border bg-muted/50 px-3 text-sm">
                                <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                {formatCustomFieldValue(def, current[def.chave]) ?? "—"}
                            </p>
                        </Field>
                    )
                }
                return (
                    <Controller
                        key={def.chave}
                        control={control}
                        name={`campos.${def.chave}`}
                        render={({ field }) => {
                            const error = fieldErrors[def.chave]?.message
                            const hint = def.descricao || undefined
                            const control = { def, id, value: field.value, onChange: field.onChange, onBlur: field.onBlur, invalid: Boolean(fieldErrors[def.chave]) }
                            return hasOwnLabel(def.tipo) ? (
                                <CustomFieldControl {...control} label={def.rotulo} isRequired={def.obrigatorio} error={error} hint={hint} />
                            ) : (
                                <Field label={label} id={id} error={error} hint={hint}>
                                    <CustomFieldControl {...control} />
                                </Field>
                            )
                        }}
                    />
                )
            })}
        </div>
    )
}
