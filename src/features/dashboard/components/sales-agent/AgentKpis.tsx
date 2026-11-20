"use client"

import { Clock, FileText, MessagesSquare, Send, TrendingUp } from "lucide-react"
import type { SalesAgentDashboardDto } from "../../types"
import type { Indicator } from "../../utils/trend"
import { IndicatorCard } from "../IndicatorCard"

const icon = (Icon: typeof Clock) => <Icon aria-hidden />

/**
 * Indicadores do período com a variação contra o período anterior; em "Todo o período" não há
 * comparação e a variação não aparece.
 */
export function AgentKpis({ data }: { data: SalesAgentDashboardDto }) {
    const value = (item: Indicator | null) => (item && !data.comparacao ? item.valor : item)
    const { totais } = data
    return (
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
            <IndicatorCard title="Atendimentos" value={value(totais.atendimentos)} icon={icon(MessagesSquare)} variation />
            <IndicatorCard title="Passagens" value={value(totais.passagens)} icon={icon(Send)} variation />
            <IndicatorCard title="% com cotação" value={value(totais.taxaCotacao)} format="percent" icon={icon(FileText)} hint="Atendimentos em que o agente montou ou enviou cotação." variation />
            <IndicatorCard title="Conversão" value={value(totais.taxaConversao)} format="percent" icon={icon(TrendingUp)} hint="Cotações do agente aceitas ÷ atendimentos." variation />
            <IndicatorCard title="Duração média" value={value(totais.duracaoMediaMin)} format="minutes" icon={icon(Clock)} variation className="col-span-2 md:col-span-1" />
        </div>
    )
}
