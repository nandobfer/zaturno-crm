"use client"

import { Bar, CartesianGrid, Cell, ComposedChart, Line, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { ChartDataTable, chartColor, useChartAnimation } from "./chart-utils"

export interface DailyPoint {
    dia: string
    contatados: number
    respostas: number
    /** Contatados acumulados em % do público. */
    acumuladoPct: number
    acumulado: number
    noPeriodo: boolean
}

const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

/** Contatos e respostas por dia (colunas) com o acumulado em % do público (linha, eixo à direita). */
export function DailyComboChart({ points, label }: { points: DailyPoint[]; label: string }) {
    const animation = useChartAnimation()
    const config = {
        contatados: { label: "Contatados no dia", color: chartColor(0) },
        respostas: { label: "Respostas no dia", color: chartColor(1) },
        acumuladoPct: { label: "Contatados acumulados", color: chartColor(2) },
    } satisfies ChartConfig
    const data = points.map((point) => ({ ...point, label: shortDay(point.dia) }))

    return (
        <div>
            <ChartContainer config={config} className="aspect-auto h-[240px] w-full" role="img" aria-label={label}>
                <ComposedChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} minTickGap={12} />
                    <YAxis yAxisId="qtd" width={40} tickLine={false} axisLine={false} allowDecimals={false} />
                    <YAxis yAxisId="pct" orientation="right" width={40} tickLine={false} axisLine={false} domain={[0, 100]} tickFormatter={(value: number) => `${value}%`} />
                    <ChartTooltip
                        content={
                            <ChartTooltipContent
                                labelFormatter={(_, payload) => `Dia ${(payload[0]?.payload as { label?: string } | undefined)?.label ?? ""}`}
                                valueFormatter={(value, item) => (item.dataKey === "acumuladoPct" ? `${Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : Number(value).toLocaleString("pt-BR"))}
                                footer={(payload) => {
                                    const point = payload[0]?.payload as (typeof data)[number] | undefined
                                    if (!point) return null
                                    return `${point.acumulado.toLocaleString("pt-BR")} clientes contatados até o dia${point.noPeriodo ? "" : " · fora do período escolhido"}`
                                }}
                            />
                        }
                    />
                    <ChartLegend content={<ChartLegendContent />} />
                    {(["contatados", "respostas"] as const).map((key) => (
                        <Bar key={key} yAxisId="qtd" dataKey={key} fill={`var(--color-${key})`} radius={[3, 3, 0, 0]} maxBarSize={18} {...animation}>
                            {/* Dias fora do recorte escolhido ficam esmaecidos. */}
                            {data.map((point) => (
                                <Cell key={point.dia} fillOpacity={point.noPeriodo ? 1 : 0.3} />
                            ))}
                        </Bar>
                    ))}
                    <Line yAxisId="pct" dataKey="acumuladoPct" type="monotone" stroke="var(--color-acumuladoPct)" strokeWidth={2} dot={false} {...animation} />
                </ComposedChart>
            </ChartContainer>
            <ChartDataTable caption={label} rows={data.map((point) => ({ label: point.label, values: [String(point.contatados), String(point.respostas), `${point.acumuladoPct}%`] }))} />
        </div>
    )
}
