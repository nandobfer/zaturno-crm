"use client"

import { NOT_CONTACTED_REASON_LABEL } from "@/features/campaigns/utils/recipient-contact"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import type { CampaignReportData } from "../../types"
import { BarsChart, DailyComboChart, DonutChart, FunnelSteps, chartColor } from "../charts"
import { SectionEmpty } from "../TabContent"
import { REASON_COLOR, REASON_ACTION } from "./report-format"

/** Gráficos do relatório por campanha (todos com tooltip), separados do layout da aba. */

export function CampaignFunnelChart({ kpis }: { kpis: CampaignReportData["kpis"] }) {
    const { colorOf } = useFunnelBoard()
    return (
        <FunnelSteps
            label="Funil da campanha"
            steps={[
                { id: "clientes", label: "Clientes", value: kpis.clientes, color: chartColor(0) },
                { id: "contatados", label: "Contatados", value: kpis.contatados, color: chartColor(1) },
                { id: "convertidos", label: "Convertidos", value: kpis.convertidos, color: colorOf("convertido") },
            ]}
        />
    )
}

export function ConversionContactChart({ conversao }: { conversao: CampaignReportData["conversao"] }) {
    return (
        <DonutChart
            label="Clientes convertidos com e sem contato"
            donut={false}
            note="Sem contato = converteu sem a mensagem da campanha ter sido entregue."
            slices={[
                { id: "com", label: "Com contato", value: conversao.comContato, color: chartColor(0), hint: "A mensagem foi entregue antes da venda" },
                { id: "sem", label: "Sem contato", value: conversao.semContato, color: "color-mix(in oklab, var(--muted-foreground) 50%, transparent)", hint: "Vendeu sem a mensagem entregue" },
            ]}
        />
    )
}

export function StagesChart({ etapas }: { etapas: CampaignReportData["etapas"] }) {
    const { labelOf, colorOf } = useFunnelBoard()
    const total = etapas.reduce((sum, item) => sum + item.total, 0)
    return (
        <BarsChart
            label="Oportunidades por etapa"
            showValues
            series={[{ key: "total", label: "Oportunidades" }]}
            data={etapas.map((item) => ({ id: item.etapa, label: labelOf(item.etapa), values: { total: item.total }, color: colorOf(item.etapa) }))}
            footer={(datum) => `${total ? Math.round(((datum.values.total ?? 0) / total) * 100) : 0}% das oportunidades da campanha`}
        />
    )
}

export function OwnersChart({ responsaveis }: { responsaveis: CampaignReportData["responsaveis"] }) {
    if (!responsaveis.length) return <SectionEmpty>Nenhuma oportunidade da campanha no funil ainda.</SectionEmpty>
    return (
        <BarsChart
            label="Oportunidades por responsável"
            orientation="bars"
            showValues
            series={[{ key: "total", label: "Oportunidades" }]}
            data={responsaveis.map((item) => ({ id: item.id, label: item.nome, values: { total: item.total }, color: item.id === "sem" ? "color-mix(in oklab, var(--muted-foreground) 50%, transparent)" : undefined }))}
        />
    )
}

export function ReasonsChart({ motivos }: { motivos: CampaignReportData["motivos"] }) {
    return (
        <DonutChart
            label="Motivos de não contato"
            centerLabel="não contatados"
            slices={motivos.map((item) => ({
                id: item.motivo,
                label: NOT_CONTACTED_REASON_LABEL[item.motivo],
                value: item.total,
                color: REASON_COLOR[item.motivo],
                hint: [item.origem, REASON_ACTION[item.motivo]].filter(Boolean).join(" · "),
            }))}
        />
    )
}

const DELIVERY = [
    ["publico", "Público"],
    ["enviadas", "Enviadas"],
    ["entregues", "Entregues"],
    ["lidas", "Lidas"],
    ["responderam", "Responderam"],
] as const

export function DeliveryChart({ entrega }: { entrega: CampaignReportData["entrega"] }) {
    return (
        <BarsChart
            label="Entrega da mensagem"
            orientation="bars"
            showValues
            series={[{ key: "clientes", label: "Clientes" }]}
            data={DELIVERY.map(([key, label], index) => ({ id: key, label, values: { clientes: entrega[key] }, color: `color-mix(in oklab, var(--chart-1) ${100 - index * 15}%, white)` }))}
            footer={(datum) => {
                const index = DELIVERY.findIndex(([key]) => key === datum.id)
                if (index <= 0) return "Clientes do público da campanha"
                const previous = entrega[DELIVERY[index - 1]![0]]
                const value = datum.values.clientes ?? 0
                return `${previous ? Math.round((value / previous) * 100) : 0}% de ${DELIVERY[index - 1]![1].toLowerCase()} · ${entrega.publico ? Math.round((value / entrega.publico) * 100) : 0}% do público`
            }}
        />
    )
}

export function DailyChart({ diario, publico }: { diario: CampaignReportData["diario"]; publico: number }) {
    if (!diario.length) return <SectionEmpty>Ainda não há dias de disparo para mostrar.</SectionEmpty>
    return (
        <DailyComboChart
            label="Evolução diária de contatos e respostas"
            points={diario.map((day) => ({ ...day, acumuladoPct: publico ? Math.round((day.acumulado / publico) * 1000) / 10 : 0 }))}
        />
    )
}
