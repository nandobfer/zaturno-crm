"use client"

import { MultiAutocomplete } from "@/components/crm/multi-autocomplete"
import { PURCHASE_RULE_CATEGORIES_MAX } from "@/features/purchase-history/utils/purchase-rules"
import { useProductCategories } from "../../../hooks/useAudienceExtras"

interface RuleCategoriesFieldProps {
    value: string[]
    onChange: (categorias: string[]) => void
    disabled?: boolean
    /** Rótulo acessível (ex.: "Categorias da regra 1"). */
    label: string
}

/** Categorias do cadastro de produtos numa regra de compra (#197): vale qualquer produto da categoria. */
export function RuleCategoriesField({ value, onChange, disabled, label }: RuleCategoriesFieldProps) {
    const categories = useProductCategories(!disabled || value.length > 0)
    const options = [...new Set([...(categories.data ?? []), ...value])].map((name) => ({ value: name, label: name }))
    return (
        <div className="space-y-1.5">
            <MultiAutocomplete
                aria-label={label}
                options={options}
                value={value}
                onChange={(next) => onChange(next.slice(0, PURCHASE_RULE_CATEGORIES_MAX))}
                placeholder={options.length ? "Buscar categoria…" : "Nenhuma categoria no cadastro de produtos"}
                emptyText="Nenhuma categoria encontrada"
                loading={categories.isLoading}
                disabled={disabled || (!categories.isLoading && options.length === 0)}
                hideSelected
            />
            {value.length === 0 && <p className="text-xs text-muted-foreground">Escolha ao menos uma categoria: vale a compra de qualquer produto dela.</p>}
        </div>
    )
}
