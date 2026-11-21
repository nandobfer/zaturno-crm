"use client"

import type { FieldPath } from "react-hook-form"
import { TextField } from "@/components/zaturno/text-field"
import { TextArea } from "@/components/zaturno/textarea"
import type { LandingForm, LandingFormApi } from "./landing-form"

interface LandingTextFieldProps {
    form: LandingFormApi
    name: FieldPath<LandingForm>
    label: string
    maxLength: number
    disabled?: boolean
    multiline?: boolean
    helperText?: string
}

/** Campo de texto do rascunho, com o erro do schema e o limite de caracteres. */
export function LandingTextField({ form, name, label, maxLength, disabled, multiline, helperText }: LandingTextFieldProps) {
    const error = form.getFieldState(name, form.formState).error?.message
    const id = `landing-${name.replace(/\./g, "-")}`
    if (multiline) return <TextArea id={id} label={label} maxLength={maxLength} rows={3} disabled={disabled} error={error} helperText={helperText} {...form.register(name)} />
    return <TextField id={id} label={label} maxLength={maxLength} disabled={disabled} error={error} helperText={helperText} {...form.register(name)} />
}
