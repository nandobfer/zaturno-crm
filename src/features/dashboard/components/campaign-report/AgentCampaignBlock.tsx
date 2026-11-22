"use client"

import { CircleDollarSign, FileText, MessagesSquare, Send, TrendingUp } from "lucide-react"
import type { AgentCampaignSummary } from "../../types"
import { IndicatorCard } from "../IndicatorCard"
import { Section } from "../TabContent"

/** "Agente Vendedor nesta campanha": atendimentos que começaram com a resposta do cliente à campanha. */
export function AgentCampaignBlock({ agent, inPeriod }: { agent: AgentCampaignSummary; inPeriod: boolean }) {
    return (
        <Section
            title="Agente Atendente nesta campanha"
            description={`Atendimentos do agente com clientes que responderam à campanha${inPeriod ? " no período" : ""}`}
            info="Conversão e valor convertido contam só as cotações montadas ou enviadas pelo agente e aceitas dentro da validade, pela data do aceite."
        >
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
                <IndicatorCard title="Atendimentos" value={agent.atendimentos} icon={<MessagesSquare aria-hidden />} />
                <IndicatorCard title="Passagens" value={agent.passagens} icon={<Send aria-hidden />} />
                <IndicatorCard title="Cotações do agente" value={agent.cotacoes} icon={<FileText aria-hidden />} />
                <IndicatorCard title="Conversão" value={agent.taxaConversao} format="percent" icon={<TrendingUp aria-hidden />} />
                <IndicatorCard title="Valor convertido" value={agent.valorConvertido} format="brl" icon={<CircleDollarSign aria-hidden />} className="col-span-2 md:col-span-1" />
            </div>
        </Section>
    )
}
