"use client"

import { Controller, useWatch } from "react-hook-form"
import { Tag } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionTabs } from "@/components/crm/option-tabs"
import { normalizeTemplateName, TEMPLATE_LIMITS, type TemplateCategory } from "../../../schemas/whatsapp-template.schema"
import { TEMPLATE_CATEGORY_HINT } from "../../../utils/template-format"
import { CharCount, FormSection, useTemplateForm } from "./FormSection"
import { FieldMessage } from "@/components/crm/field"

const CATEGORY_OPTIONS: Array<{ value: TemplateCategory; label: string }> = [
    { value: "MARKETING", label: "Marketing" },
    { value: "UTILITY", label: "Utilidade" },
    { value: "AUTHENTICATION", label: "Autenticação" },
]

/** Nome (normalizado para o formato da Meta enquanto digita) e categoria. Idioma fixo: português (pt_BR). */
export function IdentitySection({ editing, disabled }: { editing: boolean; disabled: boolean }) {
    const { control, formState } = useTemplateForm()
    const category = useWatch({ control, name: "category" }) ?? "MARKETING"
    return (
        <FormSection icon={Tag} title="Identificação" description="Idioma: português (Brasil). O nome não muda depois de criado.">
            <Controller
                control={control}
                name="name"
                render={({ field }) => (
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <Label htmlFor="template-name">Nome</Label>
                            <CharCount value={field.value ?? ""} max={TEMPLATE_LIMITS.name} />
                        </div>
                        <Input
                            id="template-name"
                            value={field.value ?? ""}
                            onChange={(event) => field.onChange(normalizeTemplateName(event.target.value))}
                            onBlur={field.onBlur}
                            disabled={editing || disabled}
                            placeholder="ex.: boas_vindas_cliente"
                            autoComplete="off"
                            className="font-mono"
                            aria-invalid={Boolean(formState.errors.name) || undefined}
                            aria-describedby="template-name-hint"
                        />
                        <p id="template-name-hint" className="text-xs text-muted-foreground">
                            Letras minúsculas, números e _. Espaços e acentos são convertidos automaticamente.
                        </p>
                        <FieldMessage message={formState.errors.name?.message} />
                    </div>
                )}
            />
            <Controller
                control={control}
                name="category"
                render={({ field }) => (
                    <div className="space-y-1.5">
                        <Label id="template-category-label">Categoria</Label>
                        <OptionTabs
                            options={CATEGORY_OPTIONS}
                            value={field.value ?? "MARKETING"}
                            onChange={field.onChange}
                            aria-labelledby="template-category-label"
                            disabled={disabled}
                            className="w-full"
                        />
                        <p className="text-xs text-muted-foreground">
                            {TEMPLATE_CATEGORY_HINT[category]} A Meta pode reclassificar a categoria na análise.
                        </p>
                    </div>
                )}
            />
        </FormSection>
    )
}
