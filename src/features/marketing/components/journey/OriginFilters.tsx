"use client"

import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { INTERACTION_KIND_LABELS, INTERACTION_KINDS, ORIGIN_CLASSES, ORIGIN_LABELS } from "../../constants"
import { useMarketingCampaigns, useMarketingForms } from "../../hooks/useMarketing"

const ALL = "todas"

interface OriginFilterValues {
    origem: string
    campanha: string
    formulario: string
    interacao: string
}

interface OriginFiltersProps extends OriginFilterValues {
    onChange: (values: OriginFilterValues) => void
}

/** Filtros da origem publicitária no funil (Kanban e Lista). Só com `marketing.view`. */
export function OriginFilters({ origem, campanha, formulario, interacao, onChange }: OriginFiltersProps) {
    const canView = usePermissions().can("marketing.view")
    const campaigns = useMarketingCampaigns(canView)
    const forms = useMarketingForms(canView)
    if (!canView) return null
    const values = { origem, campanha, formulario, interacao }
    const options = (campaigns.data ?? []).map((item) => ({ value: item.id, label: item.nome }))
    // Campanha do endereço que saiu da lista (dado vencido ou fora do alcance): continua visível para poder limpar.
    if (campanha && !options.some((item) => item.value === campanha)) options.push({ value: campanha, label: "Campanha indisponível" })
    const formOptions = (forms.data ?? []).map((item) => ({ value: item.id, label: item.nome }))
    if (formulario && !formOptions.some((item) => item.value === formulario)) formOptions.push({ value: formulario, label: "Formulário indisponível" })
    return (
        <>
            <FilterGroup label="Origem" className="min-w-[180px] flex-1">
                <div {...guideTarget("funil.filtro-origem")}>
                    <Choice label="Origem" value={origem} options={ORIGIN_CLASSES.map((value) => ({ value, label: ORIGIN_LABELS[value] }))} onChange={(next) => onChange({ ...values, origem: next })} />
                </div>
            </FilterGroup>
            {options.length > 0 && (
                <FilterGroup label="Campanha publicitária" className="min-w-[180px] flex-1">
                    <Choice label="Campanha publicitária" value={campanha} options={options} onChange={(next) => onChange({ ...values, campanha: next })} />
                </FilterGroup>
            )}
            {formOptions.length > 0 && (
                <FilterGroup label="Formulário da Meta" className="min-w-[180px] flex-1">
                    <Choice label="Formulário da Meta" value={formulario} options={formOptions} onChange={(next) => onChange({ ...values, formulario: next })} />
                </FilterGroup>
            )}
            <FilterGroup label="Momento da origem" className="min-w-[180px] flex-1">
                <Choice label="Momento da origem" value={interacao} options={INTERACTION_KINDS.map((value) => ({ value, label: INTERACTION_KIND_LABELS[value] }))} onChange={(next) => onChange({ ...values, interacao: next })} />
            </FilterGroup>
        </>
    )
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: ReadonlyArray<{ value: string; label: string }>; onChange: (value: string) => void }) {
    return (
        <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? "" : next)}>
            <SelectTrigger aria-label={label} className="h-10 w-full">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={ALL}>Todas</SelectItem>
                {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                        {option.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}
