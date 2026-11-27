"use client"

import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { ChartDataTable, chartColor, useChartAnimation } from "@/features/dashboard/components/charts/chart-utils"
import { guideTarget } from "@/features/guides/catalog/targets"
import { formatUsd } from "@/features/ai-billing/money"
import type { AiCostDayDto } from "../../costs"

const CONFIG = {
    listUsd: { label: "Custo de tabela", color: chartColor(1) },
    effectiveUsd: { label: "Custo efetivo", color: chartColor(0) },
} satisfies ChartConfig

const label = (date: string) => format(parseISO(date), "dd/MM", { locale: ptBR })
const money = (value: number | null) => (value === null ? "—" : formatUsd(value))

/** Custo de tabela e custo efetivo por dia (Brasília), em US$ (ZC-63). Dia desconhecido fica sem barra, nunca zero. */
export function AiCostByDayChart({ days }: { days: readonly AiCostDayDto[] }) {
    const animation = useChartAnimation()
    const rows = days.map((day) => ({ ...day, label: label(day.date) }))
    return (
        <div {...guideTarget("ia.custos.grafico")}>
            <ChartContainer config={CONFIG} className="aspect-auto h-[240px] w-full" role="img" aria-label="Custo por dia">
                <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} minTickGap={12} />
                    <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatUsd(value)} />
                    <ChartTooltip content={<ChartTooltipContent valueFormatter={(value) => money(value === null || value === undefined ? null : Number(value))} />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar dataKey="listUsd" fill="var(--color-listUsd)" radius={[3, 3, 0, 0]} {...animation} />
                    <Bar dataKey="effectiveUsd" fill="var(--color-effectiveUsd)" radius={[3, 3, 0, 0]} {...animation} />
                </BarChart>
            </ChartContainer>
            <ChartDataTable caption="Custo por dia" rows={days.map((day) => ({ label: label(day.date), values: [money(day.listUsd), money(day.effectiveUsd)] }))} />
        </div>
    )
}
