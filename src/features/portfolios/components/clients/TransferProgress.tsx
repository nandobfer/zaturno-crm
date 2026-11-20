"use client"

import { motion } from "framer-motion"

/** Progresso da transferência em blocos (issue #88), abaixo da barra de lote. */
export function TransferProgress({ progress }: { progress: { done: number; total: number } }) {
    const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0
    return (
        <div className="mt-2 space-y-1" role="status" aria-live="polite">
            <div className="h-1 overflow-hidden rounded-full bg-background/20">
                <motion.div className="h-full bg-background" initial={{ width: 0 }} animate={{ width: `${percent}%` }} transition={{ duration: 0.2 }} />
            </div>
            <p className="text-[11px] tabular-nums text-background/80">
                {progress.done} de {progress.total} clientes
            </p>
        </div>
    )
}
