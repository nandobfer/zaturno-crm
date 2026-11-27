"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { OptionTabs } from "@/components/crm/option-tabs"
import { guideTarget } from "@/features/guides/catalog/targets"
import type { AiCostRowDto, AiCostSummaryDto } from "../../costs"
import { CostValue } from "./CostValue"

const DIMENSIONS = [
    { value: "providers", label: "Provedor" },
    { value: "models", label: "Modelo" },
    { value: "plans", label: "Chave/plano" },
    { value: "companies", label: "Empresa" },
] as const
type Dimension = (typeof DIMENSIONS)[number]["value"]

/** Divisão do custo por provedor, modelo, chave/plano e empresa (ZC-63), com troca animada. */
export function AiCostBreakdown({ breakdown }: { breakdown: AiCostSummaryDto["breakdown"] }) {
    const [dimension, setDimension] = useState<Dimension>("providers")
    const rows: readonly AiCostRowDto[] = breakdown[dimension]
    const header = DIMENSIONS.find((item) => item.value === dimension)!.label
    return (
        <div className="space-y-3" {...guideTarget("ia.custos.divisao")}>
            <OptionTabs id="ai-costs-breakdown" aria-label="Dividir o custo por" options={DIMENSIONS} value={dimension} onChange={setDimension} className="w-full" />
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={dimension} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-sm" aria-label={`Custo por ${header.toLowerCase()}`}>
                        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                            <tr>
                                <th className="px-3 py-2 font-medium">{header}</th>
                                <th className="px-3 py-2 font-medium">Custo de tabela</th>
                                <th className="px-3 py-2 font-medium">Custo efetivo</th>
                                <th className="px-3 py-2 font-medium">Economia</th>
                                <th className="px-3 py-2 font-medium">Chamadas</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={row.key} className="border-t align-top">
                                    <th scope="row" className="px-3 py-2 text-left font-medium">
                                        {row.label}
                                    </th>
                                    <td className="px-3 py-2 tabular-nums">
                                        <CostValue usd={row.listUsd} brl={row.listBrl} partial={row.partial} estimated={row.estimated} />
                                    </td>
                                    <td className="px-3 py-2 tabular-nums">
                                        <CostValue usd={row.effectiveUsd} brl={row.effectiveBrl} partial={row.partial} />
                                    </td>
                                    <td className="px-3 py-2 tabular-nums">
                                        <CostValue usd={row.savingsUsd} brl={row.savingsBrl} partial={row.partial} />
                                    </td>
                                    <td className="px-3 py-2 tabular-nums">{row.requests.toLocaleString("pt-BR")}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
