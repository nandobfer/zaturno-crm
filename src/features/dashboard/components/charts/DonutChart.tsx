"use client"

import { Cell, Pie, PieChart } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { cn } from "@/lib/utils"
import type { ValueFormat } from "../../utils/format"
import { ChartDataTable, chartColor, fmt, percent, TOOLTIP_ON_TOP, useChartAnimation } from "./chart-utils"

export interface DonutSlice {
    id: string
    label: string
    value: number
    /** Cor CSS; padrão = paleta da empresa na ordem das fatias. */
    color?: string
    /** Contexto no tooltip e na legenda (ex.: origem do motivo). */
    hint?: string
}

interface DonutChartProps {
    slices: DonutSlice[]
    label: string
    format?: ValueFormat
    /** Rosca com o total no centro (padrão) ou pizza cheia. */
    donut?: boolean
    centerLabel?: string
    note?: string
    /** Fatia em destaque (ex.: filas críticas): borda e legenda em negrito. */
    highlight?: readonly string[]
    /** Clique numa fatia ou na legenda (ex.: aplicar o filtro correspondente). */
    onSelect?: (slice: DonutSlice) => void
    /** Fatia em destaque (as demais ficam esmaecidas). */
    selected?: string | null
}

/** Pizza/rosca com legenda (quantidade e %) e tooltip com valor, percentual e contexto. */
export function DonutChart({ slices, label, format = "number", donut = true, centerLabel, note, highlight = [], onSelect, selected = null }: DonutChartProps) {
    const animation = useChartAnimation()
    const total = slices.reduce((sum, slice) => sum + slice.value, 0)
    const data = slices.map((slice, index) => ({ ...slice, fill: slice.color ?? chartColor(index) }))
    const config = Object.fromEntries(data.map((slice) => [slice.id, { label: slice.label, color: slice.fill }])) satisfies ChartConfig

    return (
        <div className="flex flex-wrap items-center justify-center gap-5 py-1">
            <div className="relative h-40 w-40 shrink-0">
                <ChartContainer config={config} className="aspect-square h-40 w-40" role="img" aria-label={`${label}: ${data.map((slice) => `${slice.label} ${fmt(slice.value, format)}`).join(", ")}`}>
                    <PieChart>
                        <ChartTooltip
                            cursor={false}
                            wrapperStyle={TOOLTIP_ON_TOP}
                            content={
                                <ChartTooltipContent
                                    nameKey="id"
                                    hideLabel
                                    valueFormatter={(value) => fmt(Number(value), format)}
                                    footer={(payload) => {
                                        const slice = payload[0]?.payload as DonutSlice | undefined
                                        if (!slice) return null
                                        return [`${percent(slice.value, total)} do total`, slice.hint].filter(Boolean).join(" · ")
                                    }}
                                />
                            }
                        />
                        {total === 0 ? (
                            <Pie data={[{ id: "vazio", value: 1 }]} dataKey="value" innerRadius={donut ? 46 : 0} outerRadius={72} fill="var(--muted)" isAnimationActive={false} stroke="none" />
                        ) : (
                            <Pie data={data} dataKey="value" nameKey="id" innerRadius={donut ? 46 : 0} outerRadius={72} paddingAngle={data.filter((slice) => slice.value > 0).length > 1 ? 1.5 : 0} strokeWidth={2} {...animation}>
                                {data.map((slice) => (
                                    <Cell
                                        key={slice.id}
                                        fill={slice.fill}
                                        fillOpacity={selected && selected !== slice.id ? 0.35 : 1}
                                        className={cn("stroke-card outline-none", onSelect && "cursor-pointer")}
                                        onClick={onSelect ? () => onSelect(slice) : undefined}
                                    />
                                ))}
                            </Pie>
                        )}
                    </PieChart>
                </ChartContainer>
                {donut && (
                    <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center">
                        <span className="font-mono text-lg font-semibold tabular-nums">{fmt(total, format)}</span>
                        {centerLabel && <span className="text-[10px] text-muted-foreground">{centerLabel}</span>}
                    </div>
                )}
            </div>
            <ul className="min-w-[200px] flex-1 space-y-1.5 text-xs">
                {data.map((slice) => {
                    const content = (
                        <>
                            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: slice.fill }} aria-hidden />
                            <span className="min-w-0 flex-1">
                                <span className="block">{slice.label}</span>
                                {slice.hint && <span className="block text-[10px] font-normal text-muted-foreground">{slice.hint}</span>}
                            </span>
                            <span className="font-mono font-semibold tabular-nums">{fmt(slice.value, format)}</span>
                            <span className="w-9 text-right font-mono tabular-nums text-muted-foreground">{percent(slice.value, total)}</span>
                        </>
                    )
                    return (
                        <li key={slice.id} className={cn("flex items-start gap-2", highlight.includes(slice.id) && slice.value > 0 && "font-semibold")}>
                            {onSelect ? (
                                <button
                                    type="button"
                                    aria-pressed={selected === slice.id}
                                    onClick={() => onSelect(slice)}
                                    className={cn("-mx-1 flex w-full items-start gap-2 rounded px-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", selected && selected !== slice.id && "opacity-50")}
                                >
                                    {content}
                                </button>
                            ) : (
                                content
                            )}
                        </li>
                    )
                })}
                {note && <li className="pt-1 text-[11px] text-muted-foreground">{note}</li>}
            </ul>
            <ChartDataTable caption={label} rows={data.map((slice) => ({ label: slice.label, values: [fmt(slice.value, format), percent(slice.value, total)] }))} />
        </div>
    )
}
