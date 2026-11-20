"use client"

import { format, subDays } from "date-fns"
import { Building2, CalendarClock, CalendarDays, Map as MapIcon, Sparkles, UserRound } from "lucide-react"
import { Combobox } from "@/components/crm/combobox"
import { PresetDateRangeFilter, type DatePreset } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import type { CampaignReportFilters as Filters } from "../../hooks/useCampaignReport"
import type { CampaignReportDto } from "../../types"

const iso = (date: Date) => format(date, "yyyy-MM-dd")

/** Atalhos do recorte de dias (o servidor limita o recorte à vigência do disparo). */
export const REPORT_DATE_PRESETS: readonly DatePreset[] = [
    { key: "today", label: "Hoje", icon: Sparkles, getRange: () => ({ startDate: iso(new Date()), endDate: iso(new Date()) }) },
    { key: "yesterday", label: "Ontem", icon: CalendarClock, getRange: () => ({ startDate: iso(subDays(new Date(), 1)), endDate: iso(subDays(new Date(), 1)) }) },
    { key: "last-7d", label: "Últimos 7 dias", icon: CalendarDays, getRange: () => ({ startDate: iso(subDays(new Date(), 6)), endDate: iso(new Date()) }) },
]

interface CampaignReportFiltersProps {
    values: Filters
    onChange: (values: Filters) => void
    report: CampaignReportDto | undefined
}

/**
 * Filtros da aba "Por campanha" (na URL): campanha, dia ou período e regional → filial → vendedor.
 * Regional e filial só aparecem com mais de uma opção; vendedor não aparece para quem tem carteira.
 */
export function CampaignReportFilters({ values, onChange, report }: CampaignReportFiltersProps) {
    const set = (patch: Partial<Filters>) => onChange({ ...values, ...patch })
    const opcoes = report?.opcoes
    const campaigns = report?.campanhas ?? []
    const selectedCampaign = values.campanhaId || report?.campanha?.id || ""

    return (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-2" role="group" aria-label="Filtros do relatório da campanha">
            <div className="w-full min-w-[220px] flex-1 sm:max-w-md">
                <Combobox
                    className="h-8 text-xs"
                    options={campaigns.map((campaign) => ({ value: campaign.id, label: `${campaign.codigo} · ${campaign.nome}` }))}
                    value={selectedCampaign}
                    // Trocar de campanha zera o recorte e os filtros (as opções são de cada campanha).
                    onValueChange={(campanhaId) => onChange({ campanhaId, diaDe: "", diaAte: "", regional: [], filiais: [], vendedores: [] })}
                    placeholder={campaigns.length ? "Escolha a campanha" : "Nenhuma campanha disparada"}
                    searchPlaceholder="Buscar campanha..."
                    emptyText="Nenhuma campanha encontrada."
                />
            </div>
            <div className="w-full sm:w-[260px]">
                <PresetDateRangeFilter
                    startDate={values.diaDe}
                    endDate={values.diaAte}
                    onChange={(range) => set({ diaDe: range.startDate, diaAte: range.endDate })}
                    emptyLabel="Toda a campanha"
                    presets={REPORT_DATE_PRESETS}
                    className="h-8 text-xs"
                />
            </div>
            {(values.diaDe || values.diaAte) && (
                <button type="button" onClick={() => set({ diaDe: "", diaAte: "" })} className="rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted">
                    Ver toda a campanha
                </button>
            )}
            <div className="ml-auto flex flex-wrap gap-1.5">
                {opcoes && opcoes.regionais.length > 1 && (
                    <CadastroMultiSelect
                        className="h-8 min-w-[150px]"
                        options={opcoes.regionais.map((item) => ({ value: item.id, label: item.nome }))}
                        selected={values.regional}
                        // A filial depende da regional: trocar a regional limpa a filial e o vendedor.
                        onSelect={(regional) => set({ regional, filiais: [], vendedores: [] })}
                        placeholder="Todas as regionais"
                        icon={MapIcon}
                    />
                )}
                {opcoes && opcoes.filiais.length > 1 && (
                    <CadastroMultiSelect
                        className="h-8 min-w-[150px]"
                        options={opcoes.filiais.map((item) => ({ value: item.id, label: item.nome }))}
                        selected={values.filiais}
                        onSelect={(filiais) => set({ filiais, vendedores: [] })}
                        placeholder="Todas as filiais"
                        icon={Building2}
                        searchable
                    />
                )}
                {opcoes?.vendedorVisivel && opcoes.vendedores.length > 0 && (
                    <CadastroMultiSelect
                        className="h-8 min-w-[160px]"
                        options={opcoes.vendedores.map((item) => ({ value: item.id, label: item.nome }))}
                        selected={values.vendedores}
                        onSelect={(vendedores) => set({ vendedores })}
                        placeholder="Todos os vendedores"
                        icon={UserRound}
                        searchable
                    />
                )}
            </div>
        </div>
    )
}
