"use client"

import { Area, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { ValueFormat } from "../../utils/format"
import { ChartDataTable, chartColor, compactTick, fmt, useChartAnimation } from "./chart-utils"

export interface TrendPoint {
    label: string
    atual: number | null
    anterior: number | null
}

/**
 * Período atual (área) contra o mesmo período do ano anterior (linha tracejada). Mês sem dado vira
 * lacuna na linha, nunca zero (FR-067).
 */
export function TrendLineChart({ points, label, format = "brl", labels = { atual: "Período atual", anterior: "Ano anterior" } }: { points: TrendPoint[]; label: string; format?: ValueFormat; labels?: { atual: string; anterior: string } }) {
    const animation = useChartAnimation()
    const config = {
        atual: { label: labels.atual, color: chartColor(0) },
        anterior: { label: labels.anterior, color: "var(--muted-foreground)" },
    } satisfies ChartConfig

    return (
        <div>
            <ChartContainer config={config} className="aspect-auto h-[240px] w-full" role="img" aria-label={label}>
                <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                    <defs>
                        <linearGradient id="trend-atual" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--color-atual)" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="var(--color-atual)" stopOpacity={0.02} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} className="capitalize" />
                    <YAxis width={64} tickLine={false} axisLine={false} tickFormatter={(value: number) => compactTick(value, format)} />
                    <ChartTooltip
                        content={
                            <ChartTooltipContent
                                indicator="line"
                                labelFormatter={(_, payload) => <span className="capitalize">{(payload[0]?.payload as TrendPoint | undefined)?.label}</span>}
                                valueFormatter={(value) => fmt(value === null ? null : Number(value), format)}
                                footer={(payload) => {
                                    const point = payload[0]?.payload as TrendPoint | undefined
                                    if (!point) return null
                                    if (point.atual === null) return "Sem dado neste mês."
                                    if (!point.anterior) return "Sem base no ano anterior."
                                    const delta = ((point.atual - point.anterior) / point.anterior) * 100
                                    return `${delta >= 0 ? "+" : ""}${delta.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% contra o ano anterior`
                                }}
                            />
                        }
                    />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Area dataKey="atual" type="monotone" stroke="var(--color-atual)" strokeWidth={2.5} fill="url(#trend-atual)" connectNulls={false} dot={{ r: 3, fill: "var(--color-atual)" }} activeDot={{ r: 5 }} {...animation} />
                    <Line dataKey="anterior" type="monotone" stroke="var(--color-anterior)" strokeWidth={1.5} strokeDasharray="5 4" connectNulls={false} dot={false} {...animation} />
                </ComposedChart>
            </ChartContainer>
            <ChartDataTable caption={label} rows={points.map((point) => ({ label: point.label, values: [fmt(point.atual, format), fmt(point.anterior, format)] }))} />
        </div>
    )
}
