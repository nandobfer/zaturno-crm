"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Button } from "@/components/zaturno/button"
import { Search } from "@/components/zaturno/search"
import { CadastroFilterCard } from "./CadastroFilterCard"
import { FilterGroup } from "./FilterGroup"
import { ListDisplayControls, type ListDisplayControlsProps } from "./ListDisplayControls"

export const SEARCH_DEBOUNCE_MS = 500

interface ListFiltersProps {
    /** Total de registros exibido no cabeçalho do cartão. */
    total?: number
    /** Busca compartilhada (omitir para páginas sem busca). */
    search?: {
        value: string
        onChange: (value: string) => void
        placeholder: string
        label?: string
        /** Largura da busca na linha (padrão `min-w-[200px] flex-[2]`), ex.: mais estreita quando um filtro precisa de espaço. */
        className?: string
    }
    /** Zera a busca e os filtros da página. */
    onClear: () => void
    /** Filtros próprios da página, cada um num `FilterGroup` (ex.: `className="flex-1 min-w-[180px]"`). */
    children?: ReactNode
    /**
     * Segunda linha de `FilterGroup`s (telas com muitos filtros, ex.: funil). Mesmo visual; evita
     * espremer tudo numa linha só no desktop.
     */
    secondary?: ReactNode
    /** Bloco livre abaixo das linhas de filtro (ex.: filtros só da visão Lista do funil, animados). */
    extra?: ReactNode
    /**
     * Ordenar e Exibir: linha própria, sempre a última do cartão, depois de todos os filtros. No
     * celular, Ordenar vira um seletor (com o rótulo "Ordenar" acima). O "Limpar" não mexe nela.
     */
    display?: ListDisplayControlsProps
}

/**
 * Wrapper genérico de filtros das listas (padrão do Smart Desk: `CadastroFilterCard` +
 * `FilterGroup`s em linha). A busca ocupa o espaço disponível (`flex-[2]`), os filtros da página
 * dividem o resto (`flex-1`) e o botão Limpar fecha a linha. As linhas sempre quebram: o filtro que
 * não cabe desce para a linha de baixo (nada é cortado nem rola na horizontal); no celular, um
 * filtro por linha. Ordenar/Exibir (`display`) ficam numa linha própria no fim. O estado vive na URL
 * (`useUrlFilters`) na página que o usa.
 */
export function ListFilters({ total, search, onClear, children, secondary, extra, display }: ListFiltersProps) {
    const [localSearch, setLocalSearch] = useState(search?.value ?? "")
    const externalSearch = search?.value ?? ""
    const onSearchChange = search?.onChange

    // Acompanha mudanças externas (ex.: voltar no navegador, Limpar).
    const [lastExternal, setLastExternal] = useState(externalSearch)
    if (lastExternal !== externalSearch) {
        setLastExternal(externalSearch)
        setLocalSearch(externalSearch)
    }

    useEffect(() => {
        if (!onSearchChange || localSearch === externalSearch) return
        const timer = setTimeout(() => onSearchChange(localSearch), SEARCH_DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [localSearch, externalSearch, onSearchChange])

    return (
        <CadastroFilterCard total={total}>
            <div className="flex w-full flex-wrap items-end gap-150">
                {search && (
                    <FilterGroup label={search.label ?? "Busca"} className={search.className ?? "min-w-[200px] flex-[2]"}>
                        <Search label={search.label ?? "Busca"} placeholder={search.placeholder} value={localSearch} onValueChange={setLocalSearch} />
                    </FilterGroup>
                )}

                {children}

                <div className="shrink-0 max-md:ml-auto">
                    <Button
                        iconBefore="x"
                        aria-label="Limpar filtros"
                        onClick={() => {
                            setLocalSearch("")
                            onClear()
                        }}
                    >
                        Limpar
                    </Button>
                </div>
            </div>
            {secondary && <div className="flex w-full flex-wrap items-end gap-150">{secondary}</div>}
            {extra}
            {display && <ListDisplayControls {...display} />}
        </CadastroFilterCard>
    )
}
