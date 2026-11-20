"use client"

import { AnimatePresence, motion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/utils"
import type { AppointmentDto } from "../types"
import { hourLabel, weekdayLabel } from "../utils/format"

interface AgendaMobileListProps {
    days: string[]
    today: string
    items: AppointmentDto[]
    showResponsible: boolean
    onOpen: (item: AppointmentDto) => void
}

/** No celular, Dia e Semana viram uma lista por dia (só os dias com compromisso), com entrada animada. */
export function AgendaMobileList({ days, today, items, showResponsible, onOpen }: AgendaMobileListProps) {
    const groups = days.map((day) => ({ day, items: items.filter((item) => item.data === day) })).filter((group) => group.items.length > 0)
    return (
        <div className="space-y-4" data-testid="agenda-mobile-list">
            {groups.map((group) => (
                <section key={group.day} aria-label={weekdayLabel(group.day)}>
                    <h3 className={cn("mb-1.5 text-xs font-semibold capitalize text-muted-foreground", group.day === today && "text-primary")}>{weekdayLabel(group.day)}</h3>
                    <ul className="divide-y rounded-md border">
                        <AnimatePresence initial={false}>
                            {group.items.map((item) => (
                                <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit">
                                    <button type="button" onClick={() => onOpen(item)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/50">
                                        <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: getColor(item.cor).hex }} aria-hidden />
                                        <span className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground">
                                            {hourLabel(item.inicio)}–{hourLabel(item.fim)}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm font-medium">
                                                {item.tipoNome} · {item.clientNome}
                                            </span>
                                            {showResponsible && item.responsavelNome && <span className="block truncate text-xs text-muted-foreground">{item.responsavelNome}</span>}
                                        </span>
                                    </button>
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                </section>
            ))}
        </div>
    )
}
