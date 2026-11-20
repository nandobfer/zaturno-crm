"use client"

import type { ReactNode } from "react"
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react"
import { motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { TREND_LABEL, type Indicator, type Trend } from "../utils/trend"
import { formatValue, NO_DATA, type ValueFormat } from "../utils/format"

interface IndicatorCardProps {
    title: string
    /** Indicador com tendência, número simples ou `null` (sem dado — nunca zero). */
    value: Indicator | number | null
    format?: ValueFormat
    icon?: ReactNode
    hint?: string
    /** Destaque só para problema (vermelho é erro, não "número alto"). */
    critical?: boolean
    /** Mostra a variação em % contra o período anterior ("▲ 12%") no lugar de "em alta". */
    variation?: boolean
    className?: string
}

const TREND_ICON: Record<Exclude<Trend, "sem_base">, typeof ArrowUpRight> = { alta: ArrowUpRight, baixa: ArrowDownRight, estavel: Minus }
const TREND_COLOR: Record<Trend, string> = {
    alta: "text-emerald-700 dark:text-emerald-400",
    baixa: "text-red-700 dark:text-red-400",
    estavel: "text-muted-foreground",
    sem_base: "text-muted-foreground",
}

/** Cartão de indicador: número animado e tendência contra o período anterior (FR-063). */
export function IndicatorCard({ title, value, format = "number", icon, hint, critical, variation = false, className }: IndicatorCardProps) {
    const indicator = value !== null && typeof value === "object" ? value : null
    const number = indicator ? indicator.valor : value
    return (
        <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            data-indicator={title}
            data-critica={critical ? "" : undefined}
            className={cn("rounded-lg border bg-card p-3 shadow-sm transition-shadow hover:shadow-md", critical && "border-red-600/40 bg-red-600/[0.03]", className)}
        >
            <div className="mb-1.5 flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-muted-foreground">{title}</span>
                {icon && <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-md [&_svg]:h-3.5 [&_svg]:w-3.5", critical ? "bg-red-600/10 [&_svg]:text-red-700" : "bg-primary/10 [&_svg]:text-primary")}>{icon}</span>}
            </div>
            {typeof number === "number" ? (
                <AnimatedNumber value={number} formatter={(current) => formatValue(current, format)} className="font-mono text-xl font-semibold tabular-nums leading-tight text-foreground" />
            ) : (
                <span className="text-sm font-medium text-muted-foreground">{NO_DATA}</span>
            )}
            {indicator && <TrendLine indicator={indicator} format={format} variation={variation} />}
            {hint && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{hint}</p>}
        </motion.div>
    )
}

/** Variação relativa em % (sem base anterior: `null`). */
export function variationPct(indicator: Indicator): number | null {
    if (indicator.anterior === null || indicator.anterior === 0) return null
    return Math.round(((indicator.valor - indicator.anterior) / Math.abs(indicator.anterior)) * 100)
}

function TrendLine({ indicator, format, variation }: { indicator: Indicator; format: ValueFormat; variation: boolean }) {
    const Icon = indicator.tendencia === "sem_base" ? null : TREND_ICON[indicator.tendencia]
    const delta = variation ? variationPct(indicator) : null
    return (
        <p className={cn("mt-1 flex items-center gap-1 text-[11px]", TREND_COLOR[indicator.tendencia])} data-tendencia={indicator.tendencia}>
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
            <span data-variacao={delta ?? undefined}>{delta !== null ? (
                    <>
                        {`${Math.abs(delta).toLocaleString("pt-BR")}%`}
                        <span className="sr-only"> {TREND_LABEL[indicator.tendencia]}</span>
                    </>
                ) : (
                    TREND_LABEL[indicator.tendencia]
                )}
            </span>
            {indicator.anterior !== null && indicator.tendencia !== "sem_base" && (
                <span className="text-muted-foreground">· antes {formatValue(indicator.anterior, format)}</span>
            )}
        </p>
    )
}
