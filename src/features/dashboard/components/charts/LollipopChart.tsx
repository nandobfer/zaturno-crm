"use client"

import type { ReactNode } from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { ValueFormat } from "../../utils/format"
import { ChartDataTable, chartColor, fmt, useChartAnimation } from "./chart-utils"

export interface LollipopDatum {
    id: string
    label: string
    value: number | null
    hint?: ReactNode
}

interface ShapeProps {
    x?: number
    y?: number
    width?: number
    height?: number
    fill?: string
    payload?: LollipopDatum
}

/** Haste fina + ponto na ponta: compara uma taxa entre itens sem o peso visual de barras cheias. */
function Lollipop({ x = 0, y = 0, width = 0, height = 0, fill, payload }: ShapeProps) {
    if (payload?.value === null || payload?.value === undefined) return null
    const cy = y + height / 2
    return (
        <g>
            <line x1={x} x2={x + width} y1={cy} y2={cy} stroke={fill} strokeOpacity={0.5} strokeWidth={2} />
            <circle cx={x + width} cy={cy} r={6} fill={fill} className="stroke-card" strokeWidth={2} />
        </g>
    )
}

export function LollipopChart({ data, label, format = "percent", note }: { data: LollipopDatum[]; label: string; format?: ValueFormat; note?: string }) {
    const animation = useChartAnimation()
    const config = { value: { label, color: chartColor(0) } } satisfies ChartConfig
    const max = Math.max(1, ...data.map((datum) => datum.value ?? 0))
    return (
        <div>
            <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(120, data.length * 34 + 24) }} role="img" aria-label={label}>
                <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, left: 0, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                    <XAxis type="number" hide domain={[0, Math.ceil(max * 1.1)]} />
                    <YAxis type="category" dataKey="label" width={72} tickLine={false} axisLine={false} className="font-mono" />
                    <ChartTooltip
                        cursor={{ fillOpacity: 0.4 }}
                        content={
                            <ChartTooltipContent
                                labelFormatter={(_, payload) => (payload[0]?.payload as LollipopDatum | undefined)?.label}
                                valueFormatter={(value) => fmt(value === null ? null : Number(value), format)}
                                footer={(payload) => (payload[0]?.payload as LollipopDatum | undefined)?.hint ?? null}
                            />
                        }
                    />
                    <Bar dataKey="value" fill="var(--color-value)" shape={<Lollipop />} label={{ position: "right", className: "fill-foreground font-mono text-[11px]", formatter: (value: unknown) => fmt(typeof value === "number" ? value : null, format) }} {...animation} />
                </BarChart>
            </ChartContainer>
            {note && <p className="mt-1 text-[11px] text-muted-foreground">{note}</p>}
            <ChartDataTable caption={label} rows={data.map((datum) => ({ label: datum.label, values: [fmt(datum.value, format)] }))} />
        </div>
    )
}
