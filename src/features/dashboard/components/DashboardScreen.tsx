import { notFound } from "next/navigation"
import { getCompanyContext } from "@/lib/auth/server"
import { companyChartStyle } from "@/lib/companies/chart-palette"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { ProvisionalHome } from "@/features/layout/components/ProvisionalHome"
import { isSalesAgentInUse } from "@/features/sales-agent/services/agent-usage"
import { DashboardView } from "./DashboardView"

/**
 * Tela do dashboard (servidor), no caminho-base e em cada aba (`/{empresa}/dashboard/<aba>`, ZC-27). Sem filial
 * vinculada quando o cargo restringe por filial, mostra o estado de escopo vazio em vez de números.
 */
export async function DashboardScreen({ slug, aba }: { slug: string; aba: string | null }) {
    const ctx = await getCompanyContext(slug)
    if (!ctx) notFound()
    const scope = await ctx.scope("dashboard.view")
    const emptyScope = scope.allowed && Object.values(scope.dimensions).some((dim) => dim?.kind === "values" && dim.values.length === 0)
    const heading = <PageHeader title={PAGE_TITLES.dashboard} description="Seu dia, seus resultados e os números das campanhas da empresa." />
    if (emptyScope)
        return (
            <div className="space-y-6">
                {heading}
                <ProvisionalHome companyName={ctx.company.nome} emptyScope />
            </div>
        )
    // Aba "Agente Vendedor": só quando a empresa usa o agente (ligado ou com algum atendimento).
    const agentInUse = ctx.can("sales_agent.view") && (await isSalesAgentInUse(ctx.companyId))
    // Cores dos gráficos geradas da cor da marca da empresa, como variáveis `--chart-1..6`.
    return (
        <div style={companyChartStyle(ctx.company.cores)} className="space-y-6">
            {heading}
            <DashboardView agentInUse={agentInUse} aba={aba} />
        </div>
    )
}
