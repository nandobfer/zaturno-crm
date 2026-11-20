"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Funnel, FunnelChart, LabelList } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { DURATION } from "@/components/motion/presets"
import type { ValueFormat } from "../../utils/format"
import { ChartDataTable, chartColor, fmt, percent } from "./chart-utils"

export interface FunnelStep {
    id: string
    label: string
    value: number
    color?: string
}

/**
 * Funil em degraus: cada etapa com o valor e, no tooltip, a passagem da etapa anterior e a
 * participação sobre a primeira.
 */
export function FunnelSteps({ steps, label, format = "number" }: { steps: FunnelStep[]; label: string; format?: ValueFormat }) {
    // O recharts esconde os valores enquanto anima o funil e reinicia a animação a cada medida do
    // contêiner (os "traços" por segundos, #78). O desenho entra pronto, com o bloco no Framer Motion.
    const reduceMotion = useReducedMotion()
    const top = Math.max(1, ...steps.map((step) => step.value))
    // Largura mínima para o rótulo caber mesmo em etapas pequenas; o valor real fica no tooltip.
    const data = steps.map((step, index) => ({ ...step, fill: step.color ?? chartColor(index), size: Math.max(step.value, top * 0.28), shown: fmt(step.value, format) }))
    const config = Object.fromEntries(data.map((step) => [step.id, { label: step.label, color: step.fill }])) satisfies ChartConfig

    return (
        <motion.div initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: DURATION.slow, ease: "easeOut" }}>
            <ChartContainer config={config} className="mx-auto aspect-auto w-full max-w-[480px]" style={{ height: steps.length * 58 }} role="img" aria-label={`${label}: ${steps.map((step) => `${step.label} ${fmt(step.value, format)}`).join(", ")}`}>
                <FunnelChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                    <ChartTooltip
                        content={
                            <ChartTooltipContent
                                nameKey="id"
                                hideLabel
                                formatter={(_, __, item) => {
                                    const step = item.payload as (typeof data)[number]
                                    return (
                                        <div className="flex w-full items-center justify-between gap-3">
                                            <span className="flex items-center gap-2">
                                                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: step.fill }} aria-hidden />
                                                {step.label}
                                            </span>
                                            <span className="font-mono font-medium tabular-nums">{step.shown}</span>
                                        </div>
                                    )
                                }}
                                footer={(payload) => {
                                    const step = payload[0]?.payload as (typeof data)[number] | undefined
                                    if (!step) return null
                                    const index = steps.findIndex((item) => item.id === step.id)
                                    if (index <= 0) return "Início do funil"
                                    return `${percent(step.value, steps[index - 1]!.value)} de ${steps[index - 1]!.label.toLowerCase()} · ${percent(step.value, steps[0]!.value)} de ${steps[0]!.label.toLowerCase()}`
                                }}
                            />
                        }
                    />
                    <Funnel dataKey="size" data={data} nameKey="id" lastShapeType="rectangle" stroke="var(--card)" strokeWidth={3} isAnimationActive={false}>
                        <LabelList dataKey="label" position="center" fill="#fff" stroke="none" className="text-[12px] font-semibold" dy={-8} />
                        <LabelList dataKey="shown" position="center" fill="#fff" stroke="none" className="font-mono text-[13px] font-semibold" dy={9} />
                    </Funnel>
                </FunnelChart>
            </ChartContainer>
            <ChartDataTable caption={label} rows={steps.map((step) => ({ label: step.label, values: [fmt(step.value, format)] }))} />
        </motion.div>
    )
}
