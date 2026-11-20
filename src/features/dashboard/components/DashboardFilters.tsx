"use client"

import { Building2, Megaphone } from "lucide-react"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import type { CompanyBranchOption } from "@/features/companies/hooks/useCompanyDirectory"
import { cn } from "@/lib/utils"
import type { CampaignOption, DashboardFilters as DashboardFiltersValues } from "../hooks/useDashboardFilters"
import { PERIODS, PERIOD_LABEL } from "../utils/period"

interface DashboardFiltersProps {
    values: DashboardFiltersValues
    onChange: (values: DashboardFiltersValues) => void
    campaigns: CampaignOption[]
    /** Filiais visíveis; o filtro só aparece com mais de uma (FR-062). */
    branches: CompanyBranchOption[]
}

/** Filtros do dashboard (FR-062): período, campanha e filial — todos na URL. */
export function DashboardFilters({ values, onChange, campaigns, branches }: DashboardFiltersProps) {
    const set = (patch: Partial<DashboardFiltersValues>) => onChange({ ...values, ...patch })
    return (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-2" aria-label="Filtros do dashboard" role="group">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Período">
                {PERIODS.map((periodo) => {
                    const selected = values.periodo === periodo
                    return (
                        <button
                            key={periodo}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => set(periodo === "personalizado" ? { periodo } : { periodo, de: "", ate: "" })}
                            className={cn(
                                "rounded border px-2 py-1 text-xs font-medium transition-colors",
                                selected ? "border-primary bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70",
                            )}
                        >
                            {PERIOD_LABEL[periodo]}
                        </button>
                    )
                })}
            </div>
            {values.periodo === "personalizado" && (
                // Os botões de período já são os atalhos: aqui só o calendário personalizado.
                <div className="w-[240px]">
                    <PresetDateRangeFilter
                        startDate={values.de}
                        endDate={values.ate}
                        onChange={(range) => set({ de: range.startDate, ate: range.endDate })}
                        emptyLabel="Escolha o período"
                        presets={[]}
                        className="h-8 text-xs"
                    />
                </div>
            )}
            {/* Largura fixa: o seletor ocupa `w-full` por padrão e empilhava um embaixo do outro. */}
            <div className="ml-auto flex items-center gap-1.5" data-filtros-selecao="">
                {campaigns.length > 0 && (
                    <CadastroMultiSelect
                        className="h-8 w-[200px] shrink-0"
                        options={campaigns.map((campaign) => ({ value: campaign.id, label: campaign.label }))}
                        selected={values.campanha}
                        onSelect={(campanha) => set({ campanha })}
                        placeholder="Todas as campanhas"
                        icon={Megaphone}
                        searchable
                    />
                )}
                {branches.length > 1 && (
                    <CadastroMultiSelect
                        className="h-8 w-[180px] shrink-0"
                        options={branches.map((branch) => ({ value: branch.id, label: `${branch.cidade || branch.nome} (${branch.uf})` }))}
                        selected={values.filial}
                        onSelect={(filial) => set({ filial })}
                        placeholder="Todas as filiais"
                        icon={Building2}
                    />
                )}
            </div>
        </div>
    )
}
