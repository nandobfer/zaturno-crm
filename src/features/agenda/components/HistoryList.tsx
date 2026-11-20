"use client"

import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { listItem } from "@/components/motion/presets"

export interface HistoryRow {
    key: string
    texto: string
    detalhe?: string | null
    porNome: string
    em: string
}

/** Histórico de uma tarefa ou compromisso (mais recente no topo), com entrada animada. */
export function HistoryList({ rows, emptyText = "Sem histórico." }: { rows: HistoryRow[]; emptyText?: string }) {
    if (!rows.length) return <p className="text-sm text-muted-foreground">{emptyText}</p>
    return (
        <ol className="space-y-3" aria-label="Histórico">
            <AnimatePresence initial={false}>
                {[...rows].reverse().map((row) => (
                    <motion.li key={row.key} variants={listItem} initial="hidden" animate="visible" exit="exit" className="border-l-2 border-primary/30 pl-3">
                        <p className="text-sm font-medium">{row.texto}</p>
                        {row.detalhe && <p className="text-xs text-muted-foreground">{row.detalhe}</p>}
                        <p className="text-xs text-muted-foreground">
                            {row.porNome} · {format(new Date(row.em), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                        </p>
                    </motion.li>
                ))}
            </AnimatePresence>
        </ol>
    )
}
