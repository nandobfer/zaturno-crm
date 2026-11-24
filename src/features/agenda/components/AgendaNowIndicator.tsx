"use client"

import { motion } from "framer-motion"
import { AGENDA_END_HOUR, AGENDA_START_HOUR } from "../constants"
import { useBrasiliaNow } from "../hooks/useBrasiliaNow"
import { timeOf } from "../utils/brasilia-time"
import { topOfMinutes } from "../utils/grid"

/**
 * Segmento de "agora" na coluna do dia: só aparece quando o dia é hoje (relógio de Brasília) e a
 * hora está dentro da grade (6h–22h). Atualiza a cada minuto, sem re-renderizar a grade.
 */
export function AgendaNowIndicator({ day }: { day: string }) {
    const now = useBrasiliaNow()
    if (!now || now.day !== day) return null
    if (now.minutes < AGENDA_START_HOUR * 60 || now.minutes >= AGENDA_END_HOUR * 60) return null
    return (
        <motion.div
            className="pointer-events-none absolute inset-x-0 z-[6] -translate-y-1/2"
            initial={false}
            animate={{ top: topOfMinutes(now.minutes) }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            style={{ top: topOfMinutes(now.minutes) }}
            data-testid="agenda-now"
            data-time={timeOf(now.minutes)}
            aria-hidden
        >
            <div className="relative h-0.5 bg-primary">
                <span className="absolute -left-1 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-primary" />
            </div>
        </motion.div>
    )
}
