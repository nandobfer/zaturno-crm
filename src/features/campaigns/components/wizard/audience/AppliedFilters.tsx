"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import type { SegmentInput } from "../../../schemas"
import type { AppliedFilterKey } from "../../../utils/audience"
import { activeFilterKeys, filterText, type FilterTextOptions } from "../../../utils/segment-filters"

interface AppliedFiltersProps {
    filtros: SegmentInput["filtros"] | undefined
    /** Clientes que cada filtro tira do público (prévia em tempo real); ausente = sem contagem. */
    porFiltro?: Partial<Record<AppliedFilterKey, number>>
    /** Remove o filtro pelo X (ausente em somente leitura). */
    onRemove?: (key: AppliedFilterKey) => void
    names?: FilterTextOptions
}

/**
 * Bloco "Filtros aplicados" (#197): uma linha por filtro preenchido com o valor, quantos clientes ele
 * tira do público (público sem ele − público com todos) e o X para removê-lo.
 */
export function AppliedFilters({ filtros, porFiltro, onRemove, names }: AppliedFiltersProps) {
    const reduce = useReducedMotion()
    const keys = activeFilterKeys(filtros)
    return (
        <div className="space-y-2">
            <h3 className="text-sm font-semibold">Filtros aplicados</h3>
            {keys.length === 0 || !filtros ? (
                <p className="text-xs text-muted-foreground">Nenhum filtro: entra toda a base das filiais escolhidas.</p>
            ) : (
                <ul className="divide-y rounded-md border text-xs" aria-label="Filtros aplicados">
                    <AnimatePresence initial={false}>
                        {keys.map((key) => {
                            const text = filterText(filtros, key, names)
                            const removed = porFiltro?.[key] ?? 0
                            return (
                                <motion.li key={key} initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="flex items-center gap-2 overflow-hidden px-3 py-2">
                                    <span className="min-w-0 flex-1">
                                        <span className="block font-semibold text-muted-foreground">{text.label}</span> <span className="block text-foreground">{text.value}</span>
                                    </span>
                                    {porFiltro && (
                                        <span className="shrink-0 font-mono tabular-nums text-muted-foreground" title="Clientes que este filtro tira do público">
                                            {`−${removed.toLocaleString("pt-BR")}`}
                                        </span>
                                    )}
                                    {onRemove && (
                                        <button type="button" onClick={() => onRemove(key)} className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Remover o filtro ${text.label}`}>
                                            <X className="h-3.5 w-3.5" aria-hidden />
                                        </button>
                                    )}
                                </motion.li>
                            )
                        })}
                    </AnimatePresence>
                </ul>
            )}
        </div>
    )
}
