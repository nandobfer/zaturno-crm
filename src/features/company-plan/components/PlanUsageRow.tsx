"use client"

import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"
import { PLAN_FEATURES } from "@/features/plans/features"
import type { PlanUsageItemDto } from "../types"
import { formatDayTime } from "../utils/format"
import { featureUsagePercent, formatFeatureValue, usageLevel, type UsageLevel } from "../utils/usage-level"

const BAR: Record<UsageLevel, string> = { ok: "bg-success-bold", alerta: "bg-warning-bold", critico: "bg-danger-bold" }

interface PlanUsageRowProps {
    item: PlanUsageItemDto
    limiares: { alerta: number; critico: number }
}

/** Um recurso do plano: "usado / limite" e a barra nas cores dos limiares; sem limite, só o uso (sem barra). */
export function PlanUsageRow({ item, limiares }: PlanUsageRowProps) {
    const reduceMotion = useReducedMotion()
    const percent = featureUsagePercent(item.feature, item.usado, item.limite)
    const level = usageLevel(percent, limiares)
    const unavailable = item.limite === 0
    const format = (value: number) => formatFeatureValue(item.feature, value)
    const text = item.limite === null ? `${format(item.usado)} · Ilimitado` : unavailable ? "Indisponível no seu plano" : `${format(item.usado)} / ${format(item.limite)}`
    // Janelas curtas (24 h e 7 dias) mostram o início e o fim; a mensal coincide com o ciclo do plano.
    const kind = PLAN_FEATURES[item.feature]?.kind
    const daily = (kind === "diario" || kind === "semanal") && item.janela
    return (
        <li className="flex flex-col gap-075" data-testid={`plan-usage-${item.feature}`} data-level={item.limite === null ? "ilimitado" : level}>
            <div className="flex items-baseline justify-between gap-150">
                <span className="text-body font-medium text-default">{item.label}</span>
                <span className="text-body-small tabular-nums text-subtle">{text}</span>
            </div>
            {item.limite !== null && (
                <div
                    role="progressbar"
                    aria-label={item.label}
                    aria-valuemin={0}
                    aria-valuemax={item.limite}
                    aria-valuenow={Math.min(item.usado, item.limite)}
                    aria-valuetext={text}
                    className="relative h-100 w-full overflow-hidden rounded-circle bg-[var(--sp-border-bold)]"
                >
                    <motion.div
                        className={cn("h-full rounded-circle", BAR[level])}
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(percent ?? 0, 100)}%` }}
                        transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
                    />
                </div>
            )}
            {daily && item.janela && (
                <span className="text-body-small text-subtle">
                    Janela atual: {formatDayTime(item.janela.inicio)} a {formatDayTime(item.janela.fim)}
                </span>
            )}
        </li>
    )
}
