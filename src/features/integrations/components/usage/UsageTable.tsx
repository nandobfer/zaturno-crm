"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { formatUsageCount } from "../../usage-range"

const HEADER = "p-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
export const USAGE_CELL = "p-2 align-middle tabular-nums"

export interface UsageColumn<M> {
    header: string
    cell: (row: M) => ReactNode
}

export type UsageRowOf<M> = M & { key: string | null; label: string }

/** Quantidade animada com as falhas ao lado ("(2 falhas)"), quando houver. */
export function UsageCountCell({ value, failed }: { value: number; failed: number }) {
    return (
        <>
            <AnimatedNumber value={value} formatter={formatUsageCount} duration={0.3} />
            {failed > 0 && (
                <span className="ml-1 text-xs font-normal text-destructive">
                    ({failed.toLocaleString("pt-BR")} falha{failed > 1 ? "s" : ""})
                </span>
            )}
        </>
    )
}

function UsageRowView<M>({ label, row, columns, total = false }: { label: string; row: M; columns: readonly UsageColumn<M>[]; total?: boolean }) {
    return (
        <motion.tr initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={total ? "border-t bg-muted/30 font-semibold" : "border-t"}>
            <td className="p-2 align-middle">{label}</td>
            {columns.map((column) => (
                <td key={column.header} className={USAGE_CELL}>
                    {column.cell(row)}
                </td>
            ))}
        </motion.tr>
    )
}

/** Tabela de consumo por uma dimensão (uso, recurso, empresa…), com linhas animadas e a linha de total. */
export function UsageTable<M>({ title, dimension, rows, total, columns }: { title: string; dimension: string; rows: readonly UsageRowOf<M>[]; total: M; columns: readonly UsageColumn<M>[] }) {
    return (
        <div className="space-y-2">
            <p className="text-sm font-medium">{title}</p>
            <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm" aria-label={title}>
                    <thead>
                        <tr>
                            <th className={HEADER}>{dimension}</th>
                            {columns.map((column) => (
                                <th key={column.header} className={HEADER}>
                                    {column.header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        <AnimatePresence initial={false}>
                            {rows.map((row) => (
                                <UsageRowView key={row.key ?? "none"} label={row.label} row={row} columns={columns} />
                            ))}
                        </AnimatePresence>
                        <UsageRowView label="Total" row={total} columns={columns} total />
                    </tbody>
                </table>
            </div>
        </div>
    )
}
