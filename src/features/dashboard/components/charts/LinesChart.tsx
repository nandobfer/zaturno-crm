"use client"

import type { ReactNode } from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { ValueFormat } from "../../utils/format"
import { ChartDataTable, chartColor, compactTick, fmt, useChartAnimation } from "./chart-utils"

export interface LineSeries {
    key: string
    label: string
    color?: string
}

export interface LinePoint {
    id: string
    label: string
    values: Record<string, number | null>
}

/** Várias séries no tempo (ex.: atendimentos, passagens e conversões), com tooltip padronizado. */
export function LinesChart({ points, series, label, format = "number", footer }: { points: LinePoint[]; series: LineSeries[]; label: string; format?: ValueFormat; footer?: (point: LinePoint) => ReactNode }) {
    const animation = useChartAnimation()
    const resolved = series.map((item, index) => ({ ...item, stroke: item.color ?? chartColor(index) }))
    const config = Object.fromEntries(resolved.map((item) => [item.key, { label: item.label, color: item.stroke }])) satisfies ChartConfig
    const rows = points.map((point) => ({ ...point, ...point.values }))

    return (
        <div>
            <ChartContainer config={config} className="aspect-auto h-[240px] w-full" role="img" aria-label={label}>
                <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} minTickGap={12} />
                    <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(value: number) => compactTick(value, format)} />
                    <ChartTooltip
                        content={
                            <ChartTooltipContent
                                indicator="line"
                                labelFormatter={(_, payload) => (payload[0]?.payload as LinePoint | undefined)?.label}
                                valueFormatter={(value) => fmt(value === null ? null : Number(value), format)}
                                footer={(payload) => {
                                    const point = payload[0]?.payload as LinePoint | undefined
                                    return point && footer ? footer(point) : null
                                }}
                            />
                        }
                    />
                    <ChartLegend content={<ChartLegendContent />} />
                    {resolved.map((item) => (
                        <Line key={item.key} dataKey={item.key} type="monotone" stroke={`var(--color-${item.key})`} strokeWidth={2} dot={points.length <= 31 ? { r: 2.5 } : false} activeDot={{ r: 4.5 }} {...animation} />
                    ))}
                </LineChart>
            </ChartContainer>
            <ChartDataTable caption={label} rows={points.map((point) => ({ label: point.label, values: series.map((item) => fmt(point.values[item.key], format)) }))} />
        </div>
    )
}
