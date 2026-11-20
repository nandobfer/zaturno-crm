"use client"

import type { ReactNode } from "react"
import { Megaphone } from "lucide-react"
import { useCampaignReport, useCampaignReportFilters, useCampaignReportRealtime } from "../../hooks/useCampaignReport"
import type { CampaignReportData, CampaignReportDto } from "../../types"
import { Section, TabContent } from "../TabContent"
import { AgentCampaignBlock } from "./AgentCampaignBlock"
import { CampaignFunnelChart, ConversionContactChart, DailyChart, DeliveryChart, OwnersChart, ReasonsChart, StagesChart } from "./CampaignReportCharts"
import { CampaignGoalsBlock } from "./CampaignGoalsBlock"
import { CampaignReportFilters } from "./CampaignReportFilters"
import { CampaignReportHeader } from "./CampaignReportHeader"
import { CampaignReportKpis } from "./CampaignReportKpis"
import { SellerRanking } from "./SellerRanking"

const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-3 lg:grid-cols-2">{children}</div>

/**
 * Aba "Por campanha": o resultado de uma campanha disparada no escopo do usuário, com filtros
 * próprios na URL e atualização em tempo real (envios, respostas e movimentos do funil).
 */
export function CampaignReportTab() {
    const [filters, setFilters] = useCampaignReportFilters()
    const query = useCampaignReport(filters)
    useCampaignReportRealtime()

    return (
        <div className="space-y-3">
            <CampaignReportFilters values={filters} onChange={setFilters} report={query.data} />
            <TabContent
                query={query}
                label="o relatório da campanha"
                isEmpty={(data) => !data.campanha || !data.relatorio}
                empty={{ icon: Megaphone, title: "Nenhuma campanha disparada ainda", description: "O relatório aparece assim que a primeira campanha que você acompanha começar a ser disparada." }}
            >
                {(data) => <ReportBody data={data} report={data.relatorio!} />}
            </TabContent>
        </div>
    )
}

function ReportBody({ data, report }: { data: CampaignReportDto; report: CampaignReportData }) {
    const inPeriod = data.periodo !== null
    const suffix = inPeriod ? " no período" : ""
    const { kpis } = report
    return (
        <div className="space-y-3">
            <CampaignReportHeader report={data} />
            <CampaignGoalsBlock metas={data.metas} />
            <CampaignReportKpis kpis={kpis} indicators={data.indicadoresVolume} inPeriod={inPeriod} />
            {data.agente && <AgentCampaignBlock agent={data.agente} inPeriod={inPeriod} />}
            <Grid>
                <Section title="Funil da campanha" description="Clientes → contatados → convertidos" info="Contatado = a Meta entregou a mensagem. Convertido = lead da campanha com cotação aceita.">
                    <CampaignFunnelChart kpis={kpis} />
                </Section>
                <Section title="Clientes que converteram" description={`${kpis.convertidos} clientes · com contato × sem contato`}>
                    <ConversionContactChart conversao={report.conversao} />
                </Section>
            </Grid>
            <Grid>
                <Section title="Oportunidades por status" description="Etapas do funil · situação atual">
                    <StagesChart etapas={report.etapas} />
                </Section>
                <Section title="Oportunidades por responsável" description="Quantidade no funil por vendedor">
                    <OwnersChart responsaveis={report.responsaveis} />
                </Section>
            </Grid>
            <Grid>
                {data.ranking && (
                    <Section title="Ranking de vendedores" description={`Vendas convertidas na campanha${suffix}`}>
                        <SellerRanking ranking={data.ranking} indicators={data.indicadoresVolume} />
                    </Section>
                )}
                <Section title="Motivos de não contato" description={`${kpis.naoContatados} clientes · situação atual`} info="O motivo vem do código de erro da Meta ou da situação do envio. O prazo de 'não entregue' é configurado em Configurações → Dashboards.">
                    <ReasonsChart motivos={report.motivos} />
                </Section>
            </Grid>
            <Grid>
                <Section title="Entrega da mensagem" description={`Do público à resposta, em clientes${suffix}`}>
                    <DeliveryChart entrega={report.entrega} />
                </Section>
                <Section title="Evolução diária" description="Contatos e respostas por dia da campanha">
                    <DailyChart diario={report.diario} publico={report.entrega.publico} />
                </Section>
            </Grid>
        </div>
    )
}
