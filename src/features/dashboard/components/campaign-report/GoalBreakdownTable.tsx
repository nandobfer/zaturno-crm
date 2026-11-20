"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { OptionTabs } from "@/components/crm/option-tabs"
import { formatGoalValue } from "@/features/goal-types/constants"
import { cn } from "@/lib/utils"
import type { GoalBreakdown, GoalBreakdownRow } from "../../types"
import { formatValue } from "../../utils/format"

type View = "filiais" | "vendedores"

/** Valor da linha: financeira em R$; conversão em clientes convertidos (com a taxa da linha). */
export function breakdownValue(row: Pick<GoalBreakdownRow, "realizado">, metric: "financeira" | "conversao"): string {
    if (metric === "financeira") return formatGoalValue(row.realizado, "moeda")
    return `${formatValue(row.realizado)} ${row.realizado === 1 ? "cliente" : "clientes"}`
}

/**
 * Detalhamento da meta por Filial / Vendedor: realizado e participação no total, do maior para o
 * menor; as linhas dentro dos filtros da aba ficam destacadas. Sem `dashboard.ranking`, só Filial.
 */
export function GoalBreakdownTable({ breakdown, metric, label }: { breakdown: GoalBreakdown; metric: "financeira" | "conversao"; label: string }) {
    const [view, setView] = useState<View>("filiais")
    const reduceMotion = useReducedMotion()
    const effective: View = view === "vendedores" && breakdown.vendedores ? "vendedores" : "filiais"
    const rows = (effective === "vendedores" ? breakdown.vendedores : breakdown.filiais) ?? []

    return (
        <div className="space-y-2 rounded-md border bg-muted/30 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Detalhamento · {label}</span>
                {breakdown.vendedores && (
                    <OptionTabs
                        aria-label={`Detalhar ${label} por`}
                        size="xs"
                        value={effective}
                        onChange={setView}
                        options={[
                            { value: "filiais", label: "Filial" },
                            { value: "vendedores", label: "Vendedor" },
                        ]}
                    />
                )}
            </div>
            {rows.length === 0 ? (
                <p className="py-3 text-center text-xs text-muted-foreground">Nenhum realizado ainda.</p>
            ) : (
                <ul className="max-h-64 space-y-1 overflow-y-auto pr-1" aria-label={`${label} por ${effective === "vendedores" ? "vendedor" : "filial"}`}>
                    <AnimatePresence initial={false} mode="popLayout">
                        {rows.map((row) => (
                            <motion.li
                                key={`${effective}-${row.id}`}
                                variants={listItem}
                                initial="hidden"
                                animate="visible"
                                exit="exit"
                                data-filtrada={row.filtrada ? "true" : undefined}
                                aria-current={row.filtrada ? "true" : undefined}
                                className={cn("grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 rounded px-2 py-1 text-xs", row.filtrada && "bg-primary/10 font-semibold text-foreground ring-1 ring-primary/30")}
                            >
                                <span className="truncate" title={row.nome}>
                                    {row.nome}
                                </span>
                                <span className="text-right font-mono tabular-nums">
                                    {breakdownValue(row, metric)}
                                    {row.taxa !== null && <span className="ml-1 text-muted-foreground">({formatValue(row.taxa, "percent")})</span>}
                                </span>
                                <span className="flex w-24 items-center gap-1.5">
                                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                                        <motion.span
                                            className="block h-full rounded-full bg-primary"
                                            initial={false}
                                            animate={{ width: `${Math.min(100, row.participacao ?? 0)}%` }}
                                            transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
                                        />
                                    </span>
                                    <span className="w-10 text-right font-mono tabular-nums">{row.participacao === null ? "—" : formatValue(row.participacao, "percent")}</span>
                                </span>
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
        </div>
    )
}
