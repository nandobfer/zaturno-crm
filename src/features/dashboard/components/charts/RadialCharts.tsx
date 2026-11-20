"use client"

import { PolarAngleAxis, RadialBar, RadialBarChart } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { cn } from "@/lib/utils"
import { chartColor, TOOLTIP_ON_TOP, useChartAnimation } from "./chart-utils"

const pct = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`

/**
 * Medidor semicircular (0–100%) com o valor no centro; o tooltip traz o valor anterior e a
 * explicação da taxa.
 */
export function GaugeChart({ value, previous, label, description }: { value: number | null; previous?: number | null; label: string; description?: string }) {
    const animation = useChartAnimation()
    const config = { valor: { label, color: chartColor(0) } } satisfies ChartConfig
    const shown = value ?? 0
    return (
        <div className="relative mx-auto w-full max-w-[280px]">
            <ChartContainer config={config} className="aspect-[2/1] w-full" role="img" aria-label={`${label}: ${value === null ? "sem dado" : pct(value)}`}>
                <RadialBarChart data={[{ id: "valor", valor: Math.min(shown, 100), fill: "var(--color-valor)" }]} startAngle={180} endAngle={0} innerRadius="130%" outerRadius="185%" cy="95%">
                    <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
                    <ChartTooltip
                        cursor={false}
                        wrapperStyle={TOOLTIP_ON_TOP}
                        content={
                            <ChartTooltipContent
                                hideLabel
                                nameKey="id"
                                valueFormatter={() => (value === null ? "sem dado" : pct(value))}
                                footer={() => [previous !== undefined && previous !== null ? `Antes: ${pct(previous)}` : "Sem base anterior", description].filter(Boolean).join(" · ")}
                            />
                        }
                    />
                    <RadialBar dataKey="valor" background cornerRadius={8} {...animation} />
                </RadialBarChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-x-0 bottom-1 z-0 flex flex-col items-center">
                <span className="font-mono text-2xl font-semibold tabular-nums">{value === null ? "—" : pct(value)}</span>
                {previous !== undefined && previous !== null && <span className="text-[11px] text-muted-foreground">antes {pct(previous)}</span>}
            </div>
        </div>
    )
}

/** Anel de progresso (ex.: enviados sobre o público) com tooltip detalhando os números. */
export function ProgressRing({ done, total, label, details, className }: { done: number; total: number; label: string; details: Array<[string, number]>; className?: string }) {
    const animation = useChartAnimation()
    const ratio = total > 0 ? Math.min(100, (done / total) * 100) : 0
    const config = { progresso: { label, color: chartColor(0) } } satisfies ChartConfig
    return (
        <div className={cn("relative h-14 w-14 shrink-0", className)}>
            <ChartContainer config={config} className="aspect-square h-14 w-14" role="img" aria-label={`${label}: ${Math.round(ratio)}%`}>
                <RadialBarChart data={[{ id: "progresso", progresso: ratio, fill: "var(--color-progresso)" }]} startAngle={90} endAngle={-270} innerRadius="78%" outerRadius="108%">
                    <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
                    <ChartTooltip
                        cursor={false}
                        wrapperStyle={TOOLTIP_ON_TOP}
                        content={
                            <ChartTooltipContent
                                hideLabel
                                nameKey="id"
                                valueFormatter={() => `${done.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")}`}
                                footer={() => details.map(([name, count]) => `${count.toLocaleString("pt-BR")} ${name}`).join(" · ")}
                            />
                        }
                    />
                    <RadialBar dataKey="progresso" background cornerRadius={6} {...animation} />
                </RadialBarChart>
            </ChartContainer>
            <span className="pointer-events-none absolute inset-0 z-0 grid place-items-center font-mono text-[11px] font-semibold tabular-nums">{Math.round(ratio)}%</span>
        </div>
    )
}
