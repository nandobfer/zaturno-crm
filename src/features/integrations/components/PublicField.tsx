"use client"

import { Select } from "@/components/zaturno/select"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import type { PublicFieldDef, PublicFieldValue } from "@/lib/integrations/catalog"
import { SegmentedField } from "./SegmentedField"

interface PublicFieldProps {
    field: PublicFieldDef
    value: PublicFieldValue | ""
    onChange: (value: PublicFieldValue | "") => void
    disabled?: boolean
}

/**
 * Rótulo com a unidade no próprio texto. O obrigatório é só o asterisco visual (`isRequired`), sem
 * `required` nativo: o formulário da integração não tem validação nativa, quem valida é o servidor.
 */
function fieldLabel(field: PublicFieldDef): string {
    return `${field.label}${field.unit ? ` (${field.unit})` : ""}`
}

/** Campo público do formulário de integração, desenhado conforme o `kind` do catálogo. */
export function PublicField({ field, value, onChange, disabled }: PublicFieldProps) {
    const inputId = `field-${field.key}`
    const text = typeof value === "string" || typeof value === "number" ? String(value) : ""
    const placeholder = field.placeholder ?? (field.defaultValue !== undefined ? String(field.defaultValue) : undefined)

    if (field.kind === "boolean") {
        return <Switch id={inputId} label={field.label} helperText={field.description} checked={value === true} onCheckedChange={onChange} disabled={disabled} />
    }
    if (field.kind === "segmented") {
        return <SegmentedField field={field} value={text} onChange={onChange} disabled={disabled} />
    }
    if (field.kind === "select") {
        return (
            <Select
                id={inputId}
                label={fieldLabel(field)}
                isRequired={field.required}
                options={(field.options ?? []).map((option) => ({ value: option.value, label: option.label }))}
                value={text || String(field.defaultValue ?? "")}
                onValueChange={onChange}
                disabled={disabled}
                helperText={field.description}
            />
        )
    }
    if (field.kind === "textarea") {
        return (
            <TextArea
                id={inputId}
                label={fieldLabel(field)}
                isRequired={field.required}
                rows={4}
                maxLength={2000}
                placeholder={placeholder}
                value={text}
                onChange={(event) => onChange(event.target.value)}
                disabled={disabled}
                helperText={field.description}
            />
        )
    }
    return (
        <TextField
            id={inputId}
            label={fieldLabel(field)}
            isRequired={field.required}
            type={field.kind === "number" ? "number" : "text"}
            inputMode={field.kind === "number" ? "numeric" : undefined}
            min={field.min}
            max={field.max}
            placeholder={placeholder}
            value={text}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            inputClassName={field.kind === "url" ? "font-mono text-xs" : undefined}
            helperText={field.description}
        />
    )
}
