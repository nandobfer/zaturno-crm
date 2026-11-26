"use client"

import { motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { listContainer, listItem } from "@/components/motion/presets"
import { NO_CLASS, NO_CLASS_LABEL, REPURCHASE_LABELS } from "../../constants"
import type { OpportunitiesResponse } from "../../types"
import { ClassificadorClassBadge } from "../ClassificadorBadges"

/** Totais no topo de Oportunidades: Momento de recompra e Atrasados, no total e por classe (números animados). */
export function OpportunityTotals({ totals, classes }: Pick<OpportunitiesResponse, "classes"> & { totals: OpportunitiesResponse["totais"] }) {
    const momento = totals.reduce((sum, row) => sum + row.momento, 0)
    const atrasado = totals.reduce((sum, row) => sum + row.atrasado, 0)
    const byId = new Map(classes.map((item) => [item.id, item]))
    return (
        <motion.div variants={listContainer} initial="hidden" animate="visible" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Totais de oportunidades">
            <motion.div variants={listItem} className="rounded-md border bg-success p-3">
                <AnimatedNumber value={momento} className="block font-mono text-2xl font-semibold tabular-nums text-success" />
                <span className="text-xs text-muted-foreground">{REPURCHASE_LABELS.momento}</span>
            </motion.div>
            <motion.div variants={listItem} className="rounded-md border bg-warning p-3">
                <AnimatedNumber value={atrasado} className="block font-mono text-2xl font-semibold tabular-nums text-warning" />
                <span className="text-xs text-muted-foreground">{REPURCHASE_LABELS.atrasado}</span>
            </motion.div>
            <motion.div variants={listItem} className="rounded-md border p-3 sm:col-span-2">
                <span className="text-xs font-medium text-muted-foreground">Por classe (momento · atrasados)</span>
                <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
                    {totals.map((row) => {
                        const klass = row.classeId === NO_CLASS ? null : byId.get(row.classeId)
                        return (
                            <li key={row.classeId} className="flex items-center gap-1.5 text-sm">
                                <ClassificadorClassBadge classe={klass ? { nome: klass.nome, cor: klass.cor } : { nome: NO_CLASS_LABEL, cor: "cinza" }} size="sm" />
                                <span className="font-mono tabular-nums">
                                    <AnimatedNumber value={row.momento} /> · <AnimatedNumber value={row.atrasado} />
                                </span>
                            </li>
                        )
                    })}
                </ul>
            </motion.div>
        </motion.div>
    )
}
