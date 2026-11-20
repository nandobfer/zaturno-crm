"use client"

import { CircleDollarSign, Send } from "lucide-react"
import type { SalesAgentDashboardDto } from "../../types"
import { FunnelSteps } from "../charts"
import { IndicatorCard } from "../IndicatorCard"
import { Section, SectionEmpty } from "../TabContent"

const FUNNEL_INFO =
    "Convertidos = cotações do agente aceitas no período. A passagem ao vendedor fica fora do funil: o agente pode converter sem passar e quem foi passado pode não ter cotação do agente."

const DESTINO_LABEL = { vendedor: "Vendedor", bolsao: "Bolsão" } as const

/** Funil do agente (quantidade e % sobre a etapa anterior), com o valor convertido e as passagens ao lado. */
export function AgentFunnelBlock({ data }: { data: SalesAgentDashboardDto }) {
    const { etapas } = data.funil
    const valor = data.totais.valorConvertido
    const passagens = data.totais.passagens
    const destinos = data.destinos.map((item) => `${DESTINO_LABEL[item.destino]} ${item.total.toLocaleString("pt-BR")}`).join(" · ")
    return (
        <div className="grid gap-3 lg:grid-cols-3">
            <Section title="Funil do agente" description="Atendimentos → com cotação do agente → convertidos" info={FUNNEL_INFO} className="lg:col-span-2">
                {etapas[0]!.valor === 0 ? (
                    <SectionEmpty>Sem dados no período</SectionEmpty>
                ) : (
                    <>
                        <FunnelSteps label="Funil do agente" steps={etapas.map((step) => ({ id: step.id, label: step.label, value: step.valor }))} />
                        <ul className="mt-2 flex flex-wrap justify-center gap-2 text-[11px]" aria-label="Passagem entre as etapas">
                            {etapas.slice(1).map((step) => (
                                <li key={step.id} className="rounded-full border px-2 py-0.5" data-etapa={step.id}>
                                    {step.label}: <b className="font-mono">{step.pctAnterior === null ? "—" : `${step.pctAnterior.toLocaleString("pt-BR")}%`}</b> da etapa anterior
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </Section>
            <div className="flex flex-col gap-3">
                <IndicatorCard
                    title="Valor convertido"
                    value={valor && !data.comparacao ? valor.valor : valor}
                    format="brl"
                    icon={<CircleDollarSign aria-hidden />}
                    hint="Soma das cotações do agente aceitas no período, pelo valor aceito."
                    variation
                    className="flex-1"
                />
                <IndicatorCard
                    title="Passados ao vendedor"
                    value={passagens && !data.comparacao ? passagens.valor : passagens}
                    icon={<Send aria-hidden />}
                    hint={destinos ? `${destinos}. À parte do funil.` : "Passagens do agente no período, à parte do funil."}
                    variation
                    className="flex-1"
                />
            </div>
        </div>
    )
}
