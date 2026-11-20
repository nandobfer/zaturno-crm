"use client"

import { BadgeCheck, CircleDollarSign, Package, MessageCircle, MessageCircleOff, Users } from "lucide-react"
import type { CampaignReportData, VolumeIndicatorRef } from "../../types"
import { IndicatorCard } from "../IndicatorCard"
import { percentOf } from "./report-format"

const icon = (Icon: typeof Users) => <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />

/** Indicadores da campanha; um card por indicador de volume configurado pela empresa. */
export function CampaignReportKpis({ kpis, indicators, inPeriod }: { kpis: CampaignReportData["kpis"]; indicators: VolumeIndicatorRef[]; inPeriod: boolean }) {
    const suffix = inPeriod ? " no período" : ""
    return (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
            <IndicatorCard title="Clientes" value={kpis.clientes} icon={icon(Users)} hint="público da campanha" />
            <IndicatorCard title="Contatados" value={kpis.contatados} icon={icon(MessageCircle)} hint={`${percentOf(kpis.contatados, kpis.clientes)} · entregue pela Meta${suffix}`} />
            <IndicatorCard title="Não contatados" value={kpis.naoContatados} icon={icon(MessageCircleOff)} hint="situação atual" />
            <IndicatorCard title="Convertidos" value={kpis.convertidos} icon={icon(BadgeCheck)} hint={`clientes com cotação aceita${suffix}`} />
            <IndicatorCard title="Valor convertido" value={kpis.valor} format="brl" icon={icon(CircleDollarSign)} hint="soma das cotações aceitas (não é faturamento)" />
            {indicators.map((indicator) => (
                <IndicatorCard
                    key={indicator.id}
                    title={indicator.nome}
                    value={kpis.volumes[indicator.id] ?? 0}
                    format="quantity"
                    icon={icon(Package)}
                    hint={`${indicator.unidade} nas cotações aceitas${suffix}`}
                />
            ))}
        </div>
    )
}
