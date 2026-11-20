"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronDown } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { cn } from "@/lib/utils"
import { dayLabel, type PlanDayRow } from "./plan-format"

export const VISIBLE_DAYS = 10

/** Um dia útil por linha: barra proporcional ao maior dia, envios / acumulado e horário. */
export function PlanDayList({ days }: { days: readonly PlanDayRow[] }) {
    const reduceMotion = useReducedMotion()
    const [expanded, setExpanded] = useState(false)
    const peak = Math.max(1, ...days.map((day) => day.envios))
    const shown = expanded ? days : days.slice(0, VISIBLE_DAYS)
    const hidden = days.length - shown.length

    return (
        <div className="space-y-2">
            <ul className="space-y-1" aria-label="Envios por dia">
                <AnimatePresence initial={false}>
                    {shown.map((day, index) => {
                        const channel = day.limitante === "limite_diario"
                        return (
                            <motion.li
                                key={day.data}
                                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: 0.2, delay: reduceMotion ? 0 : Math.min(index, VISIBLE_DAYS) * 0.02 }}
                                className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50 sm:grid-cols-[5.5rem_minmax(0,1fr)_7.5rem_6.5rem]"
                                data-testid="plan-day"
                            >
                                <span className="capitalize text-muted-foreground">{dayLabel(day.data)}</span>
                                <div className="h-2 overflow-hidden rounded-full bg-muted" title={channel ? "Limitado pelo canal" : "Limitado pela janela"}>
                                    <motion.div
                                        className={cn("h-full rounded-full", channel ? "bg-warning-bold" : "bg-primary")}
                                        initial={reduceMotion ? false : { width: 0 }}
                                        animate={{ width: `${(day.envios / peak) * 100}%` }}
                                        transition={{ duration: 0.35, ease: "easeOut" }}
                                    />
                                </div>
                                <span className="text-right tabular-nums">
                                    <span className="font-medium">{day.envios.toLocaleString("pt-BR")}</span>
                                    <span className="text-muted-foreground"> / {day.acumulado.toLocaleString("pt-BR")}</span>
                                </span>
                                <span className="hidden text-right tabular-nums text-muted-foreground sm:block">
                                    {day.inicio}–{day.fim}
                                </span>
                            </motion.li>
                        )
                    })}
                </AnimatePresence>
            </ul>
            {(hidden > 0 || expanded) && days.length > VISIBLE_DAYS && (
                <Button appearance="subtle" size="sm" fullWidth onClick={() => setExpanded((value) => !value)}>
                    <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.2 }} className="mr-1.5 inline-flex">
                        <ChevronDown className="h-4 w-4" aria-hidden />
                    </motion.span>
                    {expanded ? "Mostrar menos" : `Mostrar mais ${hidden} ${hidden === 1 ? "dia" : "dias"}`}
                </Button>
            )}
        </div>
    )
}
