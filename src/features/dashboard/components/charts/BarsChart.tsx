"use client"

import type { ReactNode } from "react"
import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { ValueFormat } from "../../utils/format"
import { ChartDataTable, ChartSelectButtons, chartColor, compactTick, fmt, useChartAnimation } from "./chart-utils"

const CROWDED_COLUMNS = 6

export interface BarSeries {
    key: string
    label: string
    /** Cor CSS; padrão = paleta da empresa. */
    color?: string
}

export interface BarDatum {
    id: string
    label: string
    /** `null` = sem dado (lacuna declarada, nunca zero). */
    values: Record<string, number | null>
    /** Cor própria da barra (ex.: etapa do funil, status da campanha) — só com uma série. */
    color?: string
    /** Contexto no tooltip (ex.: regional da filial). */
    hint?: string
}

interface BarsChartProps {
    data: BarDatum[]
    series: BarSeries[]
    label: string
    format?: ValueFormat
    /** Colunas (vertical, padrão) ou barras deitadas (horizontal, para nomes longos). */
    orientation?: "columns" | "bars"
    stacked?: boolean
    /** Valor escrito na ponta da barra. */
    showValues?: boolean
    height?: number
    footer?: (datum: BarDatum) => ReactNode
    /** Clique numa barra (ex.: aplicar o filtro correspondente). Também acessível pelo teclado. */
    onSelect?: (datum: BarDatum) => void
    /** Barra em destaque (as demais ficam esmaecidas). */
    selected?: string | null
}

/**
 * Barras/colunas (uma ou mais séries, empilhadas ou não) com tooltip padronizado. Sem dado vira
 * lacuna com "sem dado" no tooltip e na tabela oculta.
 */
export function BarsChart({ data, series, label, format = "number", orientation = "columns", stacked = false, showValues = false, height, footer, onSelect, selected = null }: BarsChartProps) {
    const animation = useChartAnimation()
    const horizontal = orientation === "bars"
    const resolved = series.map((item, index) => ({ ...item, fill: item.color ?? chartColor(index) }))
    const config = Object.fromEntries(resolved.map((item) => [item.key, { label: item.label, color: item.fill }])) satisfies ChartConfig
    const rows = data.map((datum) => ({ ...datum, ...Object.fromEntries(series.map((item) => [item.key, datum.values[item.key] ?? null])) }))
    // Muitas colunas: nomes inclinados (senão se sobrepõem); o nome inteiro fica no tooltip.
    const crowded = !horizontal && data.length > CROWDED_COLUMNS
    const chartHeight = height ?? (horizontal ? Math.max(120, data.length * 34 + 30) : crowded ? 260 : 220)
    const single = series.length === 1

    return (
        <div>
            <ChartContainer config={config} className="aspect-auto w-full" style={{ height: chartHeight }} role="img" aria-label={label}>
                <BarChart data={rows} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: showValues && !horizontal ? 18 : 6, right: showValues && horizontal ? 64 : 8, left: 0, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid vertical={horizontal} horizontal={!horizontal} strokeDasharray="3 3" />
                    {horizontal ? (
                        <>
                            <XAxis type="number" hide />
                            <YAxis type="category" dataKey="label" width={130} tickLine={false} axisLine={false} tickFormatter={(value: string) => (value.length > 18 ? `${value.slice(0, 17)}…` : value)} />
                        </>
                    ) : (
                        <>
                            <XAxis
                                dataKey="label"
                                tickLine={false}
                                axisLine={false}
                                interval={0}
                                tickMargin={6}
                                angle={crowded ? -35 : 0}
                                textAnchor={crowded ? "end" : "middle"}
                                height={crowded ? 64 : 30}
                                tickFormatter={(value: string) => (value.length > 12 ? `${value.slice(0, 11)}…` : value)}
                            />
                            <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(value: number) => compactTick(value, format)} />
                        </>
                    )}
                    <ChartTooltip
                        cursor={{ fillOpacity: 0.5 }}
                        content={
                            <ChartTooltipContent
                                labelKey="label"
                                labelFormatter={(_, payload) => (payload[0]?.payload as BarDatum | undefined)?.label}
                                valueFormatter={(value) => fmt(value === null ? null : Number(value), format)}
                                footer={(payload) => {
                                    const datum = payload[0]?.payload as BarDatum | undefined
                                    if (!datum) return null
                                    return footer?.(datum) ?? datum.hint ?? null
                                }}
                            />
                        }
                    />
                    {!single && <ChartLegend content={<ChartLegendContent />} />}
                    {resolved.map((item, index) => (
                        <Bar
                            key={item.key}
                            dataKey={item.key}
                            fill={item.fill}
                            stackId={stacked ? "total" : undefined}
                            radius={stacked ? (index === resolved.length - 1 ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0) : horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
                            maxBarSize={horizontal ? 22 : 40}
                            className={onSelect ? "cursor-pointer" : undefined}
                            onClick={onSelect ? (entry: { payload?: BarDatum }) => entry.payload && onSelect(entry.payload) : undefined}
                            {...animation}
                        >
                            {single && data.map((datum) => <Cell key={datum.id} fill={datum.color ?? item.fill} fillOpacity={selected && selected !== datum.id ? 0.35 : 1} />)}
                            {showValues && single && (
                                <LabelList dataKey={item.key} position={horizontal ? "right" : "top"} className="fill-foreground font-mono text-[11px]" formatter={(value: unknown) => (typeof value === "number" ? fmt(value, format) : "sem dado")} />
                            )}
                        </Bar>
                    ))}
                </BarChart>
            </ChartContainer>
            <ChartDataTable caption={label} rows={data.map((datum) => ({ label: datum.label, values: series.map((item) => fmt(datum.values[item.key], format)) }))} />
            {onSelect && <ChartSelectButtons label={label} items={data} selected={selected} onSelect={onSelect} />}
        </div>
    )
}
