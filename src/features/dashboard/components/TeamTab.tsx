"use client"

import { Users } from "lucide-react"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { DashboardFilters } from "../hooks/useDashboardFilters"
import { useTeam } from "../hooks/useTeam"
import { BarsChart } from "./charts"
import { SellersTable } from "./SellersTable"
import { Section, TabContent } from "./TabContent"
import { TeamCards } from "./TeamCards"
import { UnassignedLeads } from "./UnassignedLeads"

/** "Time" (FR-066): cartões interativos, vendedores em ordem alfabética e atribuição de leads. */
export function TeamTab({ filters }: { filters: DashboardFilters }) {
    const query = useTeam(filters)
    const { can } = usePermissions()
    const canAssign = can("funnel.assign")
    const members = useCompanyMembers(canAssign)
    return (
        <TabContent
            query={query}
            label="o time"
            isEmpty={(data) => data.vendedores.length === 0 && data.leadsSemResponsavel.length === 0 && Object.values(data.cards).every((card) => card.total === 0)}
            empty={{ icon: Users, title: "Nada para acompanhar no time", description: "Não há vendedores, conversas nem leads no seu escopo para este período." }}
        >
            {(data) => (
                <div className="space-y-3">
                    <TeamCards cards={data.cards} />
                    {data.vendedores.length > 0 && (
                        <Section title="Carga por vendedor" description="Conversas de cada um e o que está atrasado." info="Aguardando = o cliente espera resposta; SLA estourado = passou do prazo de resposta.">
                            <BarsChart
                                label="Carga por vendedor"
                                orientation="bars"
                                stacked
                                series={[
                                    { key: "outras", label: "Demais conversas", color: "var(--chart-1)" },
                                    { key: "aguardando", label: "Aguardando no prazo", color: "#f59e0b" },
                                    { key: "sla", label: "SLA estourado", color: "#dc2626" },
                                ]}
                                data={[...data.vendedores]
                                    .sort((a, b) => b.conversas - a.conversas)
                                    .map((seller) => ({
                                        id: seller.id,
                                        label: seller.nome,
                                        values: { outras: Math.max(0, seller.conversas - seller.aguardando), aguardando: Math.max(0, seller.aguardando - seller.slaEstourado), sla: seller.slaEstourado },
                                    }))}
                                footer={(datum) => {
                                    const seller = data.vendedores.find((item) => item.id === datum.id)
                                    return seller ? `${seller.conversas.toLocaleString("pt-BR")} conversas · ${seller.leadsAtivos.toLocaleString("pt-BR")} leads ativos` : null
                                }}
                            />
                        </Section>
                    )}
                    <div className="grid gap-3 xl:grid-cols-3">
                        <div className="xl:col-span-2">
                            <Section title="Vendedores" description="Em ordem alfabética.">
                                <SellersTable sellers={data.vendedores} />
                            </Section>
                        </div>
                        <Section title="Leads sem responsável" description={canAssign ? "Escolha o responsável sem sair do dashboard." : undefined}>
                            <UnassignedLeads leads={data.leadsSemResponsavel} members={members.data ?? []} canAssign={canAssign} />
                        </Section>
                    </div>
                </div>
            )}
        </TabContent>
    )
}
