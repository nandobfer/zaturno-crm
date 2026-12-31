"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Building2, Megaphone, User } from "lucide-react"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { OptionTabs } from "@/components/crm/option-tabs"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { CompanyBranchOption, CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import type { FunnelFilters as FunnelFiltersValues } from "../hooks/useFunnel"
import type { FunnelViewMode } from "../hooks/useFunnelPreferences"
import { IDLE_BUCKETS, QUOTE_FILTERS, WINDOW_FILTERS } from "../utils/lead-table"
import { INTERACTION_KINDS, ORIGIN_CLASSES } from "@/features/marketing/constants"
import { OriginFilters } from "@/features/marketing/components/journey/OriginFilters"
import { FunnelListFilters } from "./list/FunnelListFilters"
import { UNCLOSED_PERIOD_SHORTCUTS, UNCLOSED_REASONS, UNCLOSED_SITUATIONS } from "@/features/unclosed-quotes/constants"
import { UNCLOSED_PERIOD_BETWEEN } from "@/features/unclosed-quotes/utils/unclosed-params"

export const FUNNEL_FILTER_SCHEMA: UrlFilterSchema<FunnelFiltersValues> = {
    busca: urlFilterCodecs.string(),
    filial: urlFilterCodecs.strings(),
    campanha: urlFilterCodecs.strings(),
    responsavel: urlFilterCodecs.strings(),
    de: urlFilterCodecs.string(),
    ate: urlFilterCodecs.string(),
    quentes: urlFilterCodecs.string(),
    encerrada: urlFilterCodecs.string(),
    origem: urlFilterCodecs.string<string>(ORIGIN_CLASSES),
    campanhaPub: urlFilterCodecs.string(),
    formularioPub: urlFilterCodecs.string(),
    interacao: urlFilterCodecs.string<string>(INTERACTION_KINDS),
    ordenar: urlFilterCodecs.string(["ordem", "interesse"]),
    // Etapas são as colunas do quadro da empresa (ZC-29): a chave é livre aqui e conferida na tela/API.
    etapa: urlFilterCodecs.strings<string>(),
    parado: urlFilterCodecs.string<string>(IDLE_BUCKETS),
    cotacao: urlFilterCodecs.string<string>(QUOTE_FILTERS),
    janela: urlFilterCodecs.string<string>(WINDOW_FILTERS),
    ordem: urlFilterCodecs.string(),
    pagina: urlFilterCodecs.string(),
    ncPeriodo: urlFilterCodecs.string<string>([...UNCLOSED_PERIOD_SHORTCUTS, UNCLOSED_PERIOD_BETWEEN]),
    ncDe: urlFilterCodecs.string(),
    ncAte: urlFilterCodecs.string(),
    ncSituacao: urlFilterCodecs.strings<string>(UNCLOSED_SITUATIONS),
    ncMotivo: urlFilterCodecs.strings<string>(UNCLOSED_REASONS),
    ncProduto: urlFilterCodecs.strings(),
    ncValorDe: urlFilterCodecs.string(),
    ncValorAte: urlFilterCodecs.string(),
}

interface FunnelFiltersProps {
    values: FunnelFiltersValues
    onChange: (values: FunnelFiltersValues) => void
    onClear: () => void
    total: number
    branches: CompanyBranchOption[]
    members: CompanyMemberOption[]
    campaigns: Array<{ id: string; label: string }>
    /** Kanban ou Lista (preferência do navegador, fora da URL; "Limpar" não mexe). */
    view: FunnelViewMode
    onViewChange: (view: FunnelViewMode) => void
}

const TAB_CLASS = "h-10 items-stretch"
const VIEWS = [
    { value: "kanban", label: "Kanban" },
    { value: "lista", label: "Lista" },
] as const
const SORTS = [
    { value: "ordem", label: "Ordem do funil" },
    { value: "interesse", label: "Por interesse" },
] as const

/**
 * Filtros do funil no padrão das listas (`ListFilters`), todos na URL. Linha 1: busca,
 * filial, campanha e responsável. Linha 2: última movimentação, interesse e campanha encerrada. Na
 * Lista, uma linha a mais com os filtros só dela (etapa, dias parado, cotação, janela de 24 h e
 * Bolsão), que entra e sai animada. Por último, a linha própria de Ordenar (só Kanban) e Exibir.
 */
export function FunnelFilters({ values, onChange, onClear, total, branches, members, campaigns, view, onViewChange }: FunnelFiltersProps) {
    const set = (patch: Partial<FunnelFiltersValues>) => onChange({ ...values, ...patch })
    const list = view === "lista"
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{ value: values.busca, onChange: (busca) => set({ busca }), placeholder: "Razão social, fantasia, documento, cidade ou celular..." }}
            secondary={
                <>
                    <FilterGroup label="Última movimentação" className="min-w-[200px] flex-1">
                        <PresetDateRangeFilter startDate={values.de} endDate={values.ate} onChange={(range) => set({ de: range.startDate, ate: range.endDate })} emptyLabel="Qualquer data" />
                    </FilterGroup>
                    <FilterGroup label="Interesse" className="min-w-[180px] flex-1">
                        <OptionTabs
                            aria-label="Interesse"
                            className={TAB_CLASS}
                            value={values.quentes ? "quentes" : "todos"}
                            onChange={(value) => set({ quentes: value === "quentes" ? "1" : "" })}
                            options={[
                                { value: "todos", label: "Todos" },
                                { value: "quentes", label: "Apenas 4+" },
                            ]}
                        />
                    </FilterGroup>
                    {campaigns.length > 0 && (
                        <FilterGroup label="Campanha de origem" className="min-w-[180px] flex-1">
                            <OptionTabs
                                aria-label="Campanha de origem"
                                className={TAB_CLASS}
                                value={values.encerrada === "sim" ? "encerrada" : "todas"}
                                onChange={(value) => set({ encerrada: value === "encerrada" ? "sim" : "" })}
                                options={[
                                    { value: "todas", label: "Todas" },
                                    { value: "encerrada", label: "Encerrada" },
                                ]}
                            />
                        </FilterGroup>
                    )}
                    <OriginFilters origem={values.origem} campanha={values.campanhaPub} formulario={values.formularioPub} interacao={values.interacao} onChange={({ origem, campanha, formulario, interacao }) => set({ origem, campanhaPub: campanha, formularioPub: formulario, interacao })} />
                </>
            }
            display={{
                sort: list ? undefined : { value: values.ordenar === "interesse" ? "interesse" : "ordem", options: SORTS, onChange: (ordenar: string) => set({ ordenar }) },
                view: { value: view, options: VIEWS, onChange: onViewChange },
            }}
            extra={
                <AnimatePresence initial={false}>
                    {list && (
                        <motion.div key="list-filters" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                            <FunnelListFilters values={values} onChange={set} />
                        </motion.div>
                    )}
                </AnimatePresence>
            }
        >
            {branches.length > 0 && (
                <FilterGroup label="Filial" className="min-w-[180px] flex-1">
                    <CadastroMultiSelect
                        options={branches.map((branch) => ({ value: branch.id, label: `${branch.codigo} · ${branch.nome}` }))}
                        selected={values.filial}
                        onSelect={(filial) => set({ filial })}
                        placeholder="Todas"
                        icon={Building2}
                        searchable
                        searchPlaceholder="Buscar filial..."
                    />
                </FilterGroup>
            )}
            {campaigns.length > 0 && (
                <FilterGroup label="Campanha" className="min-w-[180px] flex-1">
                    <CadastroMultiSelect
                        options={campaigns.map((campaign) => ({ value: campaign.id, label: campaign.label }))}
                        selected={values.campanha}
                        onSelect={(campanha) => set({ campanha })}
                        placeholder="Todas"
                        icon={Megaphone}
                        searchable
                        searchPlaceholder="Buscar campanha..."
                    />
                </FilterGroup>
            )}
            <FilterGroup label="Responsável" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={[{ value: "sem", label: "Sem responsável" }, ...members.map((member) => ({ value: member.id, label: member.nome }))]}
                    selected={values.responsavel}
                    onSelect={(responsavel) => set({ responsavel })}
                    placeholder="Todos"
                    icon={User}
                    searchable
                    searchPlaceholder="Buscar responsável..."
                />
            </FilterGroup>
        </ListFilters>
    )
}
