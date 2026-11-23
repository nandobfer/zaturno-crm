"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Construction, Layers } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { UnclosedQuoteFields } from "@/features/unclosed-quotes/components/UnclosedQuoteFields"
import { EMPTY_UNCLOSED_PARAMS, unclosedFilterFromParams, unclosedParamsFromFilter } from "@/features/unclosed-quotes/utils/unclosed-params"
import { orderedColumns } from "../../board"
import type { FunnelFilters } from "../../hooks/useFunnel"
import { useFunnelBoard } from "../../hooks/useFunnelBoard"
import { IDLE_BUCKET_LABEL, IDLE_BUCKETS, QUOTE_FILTER_LABEL, QUOTE_FILTERS, WINDOW_FILTER_LABEL, WINDOW_FILTERS } from "../../utils/lead-table"

const ALL = "todos"
const TAB_CLASS = "h-10 items-stretch"

function ChoiceSelect<T extends string>({ label, value, options, labels, onChange }: { label: string; value: string; options: readonly T[]; labels: Record<T, string>; onChange: (value: T | "") => void }) {
    return (
        <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? "" : (next as T))}>
            <SelectTrigger aria-label={label} className="h-10 w-full">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={ALL}>Todos</SelectItem>
                {options.map((option) => (
                    <SelectItem key={option} value={option}>
                        {labels[option]}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}

/**
 * Filtros só da visão Lista: etapa (sem escolha = as 4 ativas), dias parado, cotação
 * e janela de 24 h. O Bolsão depende da #50 e aparece "Em desenvolvimento", sem controle ativo.
 */
export function FunnelListFilters({ values, onChange }: { values: FunnelFilters; onChange: (patch: Partial<FunnelFilters>) => void }) {
    const reduce = useReducedMotion()
    const { board } = useFunnelBoard()
    return (
        <div className="mt-3 flex w-full flex-wrap items-end gap-3 border-t pt-3" data-testid="funnel-list-filters">
            <FilterGroup label="Etapa" className="min-w-[200px] flex-1">
                <CadastroMultiSelect
                    options={(board ? orderedColumns(board) : []).map((stage) => ({ value: stage.key, label: stage.nome }))}
                    selected={values.etapa}
                    onSelect={(etapa) => onChange({ etapa })}
                    placeholder="Etapas ativas"
                    icon={Layers}
                />
            </FilterGroup>
            <FilterGroup label="Dias parado" className="min-w-[170px] flex-1">
                <ChoiceSelect label="Dias parado" value={values.parado} options={IDLE_BUCKETS} labels={IDLE_BUCKET_LABEL} onChange={(parado) => onChange({ parado })} />
            </FilterGroup>
            <FilterGroup label="Cotação" className="min-w-[200px] flex-1">
                <ChoiceSelect label="Cotação" value={values.cotacao} options={QUOTE_FILTERS} labels={QUOTE_FILTER_LABEL} onChange={(cotacao) => onChange({ cotacao, pagina: "", ...(cotacao === "nao_fechada" ? {} : EMPTY_UNCLOSED_PARAMS) })} />
            </FilterGroup>
            <FilterGroup label="Janela de 24 h" className="min-w-[200px] flex-1">
                <OptionTabs
                    aria-label="Janela de 24 h"
                    className={TAB_CLASS}
                    value={values.janela || ALL}
                    onChange={(janela) => onChange({ janela: janela === ALL ? "" : janela })}
                    options={[{ value: ALL, label: "Todas" }, ...WINDOW_FILTERS.map((value) => ({ value, label: WINDOW_FILTER_LABEL[value] }))]}
                />
            </FilterGroup>
            <FilterGroup label="Bolsão" className="min-w-[180px] flex-1">
                <span
                    aria-disabled="true"
                    title="Depende da Visualização do Bolsão (#50)."
                    className="flex h-10 items-center gap-2 rounded-md border border-dashed bg-muted/30 px-3 text-xs text-muted-foreground"
                >
                    <Construction className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
                    <span className="rounded-full bg-warning px-2 py-0.5 text-[10px] font-semibold text-warning">Em desenvolvimento</span>
                </span>
            </FilterGroup>
            <AnimatePresence initial={false}>
                {values.cotacao === "nao_fechada" && (
                    <motion.div
                        key="nao-fechada"
                        initial={reduce ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={reduce ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="w-full overflow-hidden"
                        data-testid="funnel-unclosed-filters"
                    >
                        <div className="rounded-md border p-4">
                            <p className="mb-3 text-sm font-semibold">Cotação não fechada</p>
                            <UnclosedQuoteFields value={unclosedFilterFromParams(values)} onChange={(filter) => onChange({ ...unclosedParamsFromFilter(filter), pagina: "" })} />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
