"use client"

import { AnimatePresence, motion } from "framer-motion"
import { OptionTabs, type OptionTabsOption } from "@/components/crm/option-tabs"
import { Select } from "@/components/zaturno/select"
import { cn } from "@/lib/zaturno/utils"
import { FilterGroup } from "./FilterGroup"

const TAB_CLASS = "h-10 items-stretch whitespace-nowrap"

export interface ListDisplayControl<T extends string> {
    value: T
    options: readonly OptionTabsOption<T>[]
    /** Sintaxe de método: aceita o tipo próprio de cada tela (ex.: `ProductSort`). */
    onChange(value: T): void
}

export interface ListDisplayControlsProps<S extends string = string, V extends string = string> {
    /** Ordenação da lista (no celular vira o seletor "Ordenar: X"). */
    sort?: ListDisplayControl<S>
    /** Forma de exibição (ex.: Cards/Lista, Kanban/Lista). */
    view?: ListDisplayControl<V>
}

/** Largura mínima do "Ordenar" no desktop: cabe todas as opções sem cortar o texto. */
function sortMinWidth(count: number): string {
    return count >= 4 ? "md:min-w-[380px]" : count === 3 ? "md:min-w-[300px]" : "md:min-w-[240px]"
}

/** Ordenar: abas no desktop (≥ 768 px) e seletor no celular, com o rótulo "Ordenar" acima. */
function SortControl<T extends string>({ value, options, onChange }: ListDisplayControl<T>) {
    return (
        <FilterGroup label="Ordenar" className="flex-1">
            <OptionTabs aria-label="Ordenar" className={cn(TAB_CLASS, "hidden md:flex")} value={value} onChange={onChange} options={options} />
            <div className="md:hidden" data-testid="list-sort-select">
                <Select label="Ordenar por" isLabelHidden size="lg" value={value} onValueChange={(next) => onChange(next as T)} options={[...options]} />
            </div>
        </FilterGroup>
    )
}

/**
 * Linha própria de Ordenar e Exibir, sempre no fim do cartão de filtros (`ListFilters` prop
 * `display`), separada dos filtros. Não tira registros da lista: o "Limpar" não mexe nela.
 * Ordenar entra e sai animado (ex.: o funil só ordena no Kanban).
 */
export function ListDisplayControls<S extends string, V extends string>({ sort, view }: ListDisplayControlsProps<S, V>) {
    if (!sort && !view) return null
    return (
        <div className="mt-3 flex w-full flex-wrap items-end gap-3 border-t border-default pt-3" data-testid="list-display-controls">
            <AnimatePresence initial={false} mode="popLayout">
                {sort && (
                    <motion.div
                        key="sort"
                        layout
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.2 }}
                        className={cn("flex min-w-[180px] flex-[2] max-md:basis-full", sortMinWidth(sort.options.length))}
                    >
                        <SortControl {...sort} />
                    </motion.div>
                )}
                {view && (
                    <motion.div key="view" layout transition={{ duration: 0.2 }} className="flex min-w-[180px] flex-1 max-md:basis-full">
                        <FilterGroup label="Exibir" className="flex-1">
                            <OptionTabs aria-label="Exibir" className={TAB_CLASS} value={view.value} onChange={view.onChange} options={view.options} />
                        </FilterGroup>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
