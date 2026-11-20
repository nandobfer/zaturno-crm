"use client"

import { Database, MessageCircle, MessageCircleOff, Percent, UserPlus, UserRoundSearch, Users } from "lucide-react"
import type { DashboardFilters } from "../hooks/useDashboardFilters"
import { useBase } from "../hooks/useBase"
import { DonutChart, RankedBarsCard } from "./charts"
import { IndicatorCard } from "./IndicatorCard"
import { Section, TabContent } from "./TabContent"

/** "Base" (Diretoria): só agregados — nunca nome ou documento de cliente (FR-068). */
export function BaseTab({ filters }: { filters: DashboardFilters }) {
    const query = useBase(filters)
    return (
        <TabContent
            query={query}
            label="a base de clientes"
            isEmpty={(data) => data.clientes === 0 && data.naoIdentificados === 0}
            empty={{ icon: Database, title: "Nenhum cliente na base", description: "Importe ou cadastre clientes para ver os números da base." }}
        >
            {(data) => (
                <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
                        <IndicatorCard title="Clientes" value={data.clientes} icon={<Users />} />
                        <IndicatorCard title="Novos clientes" value={data.novosClientes} icon={<UserPlus />} />
                        <IndicatorCard title="Com WhatsApp" value={data.comWhatsapp} icon={<MessageCircle />} />
                        <IndicatorCard title="Opt-out" value={data.optOut} icon={<MessageCircleOff />} />
                        <IndicatorCard title="Taxa de opt-out" value={data.taxaOptOut} format="percent" icon={<Percent />} />
                        <IndicatorCard title="Contatos não identificados" value={data.naoIdentificados} icon={<UserRoundSearch />} />
                    </div>
                    <div className="grid gap-3 lg:grid-cols-3">
                        <Section title="Alcance pelo WhatsApp" description="Quem as campanhas conseguem alcançar." info="Clientes com WhatsApp válido e sem opt-out recebem campanhas; opt-out e sem WhatsApp ficam de fora.">
                            <DonutChart
                                label="Alcance pelo WhatsApp"
                                centerLabel="clientes"
                                slices={[
                                    { id: "alcancaveis", label: "Com WhatsApp e sem opt-out", value: data.alcance.alcancaveis, color: "var(--chart-1)", hint: "Recebem campanhas" },
                                    { id: "opt_out", label: "Opt-out", value: data.alcance.optOut, color: "var(--color-stage-opt-out)", hint: "Pediram para não receber" },
                                    { id: "sem_whatsapp", label: "Sem WhatsApp", value: data.alcance.semWhatsapp, color: "color-mix(in oklab, var(--muted-foreground) 45%, transparent)", hint: "Sem número de WhatsApp válido" },
                                ]}
                            />
                        </Section>
                        <RankedBarsCard
                            title="Clientes por filial"
                            className="lg:col-span-2"
                            seriesLabel="Clientes"
                            empty="Nenhuma filial com clientes."
                            items={data.porFilial.map((branch) => ({ id: branch.filialId, label: branch.nome, value: branch.clientes }))}
                            footer={(datum) => `${Math.round(((datum.values.valor ?? 0) / Math.max(data.clientes, 1)) * 100)}% da base`}
                        />
                    </div>
                </div>
            )}
        </TabContent>
    )
}
