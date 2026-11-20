import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { notFound } from "next/navigation"
import { getCompanyContext } from "@/lib/auth/server"
import { brandChartPalette, chartPaletteStyle } from "@/lib/companies/chart-palette"
import { DashboardView } from "@/features/dashboard/components/DashboardView"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { ProvisionalHome } from "@/features/layout/components/ProvisionalHome"
import { isSalesAgentInUse } from "@/features/sales-agent/services/agent-usage"

export const metadata: Metadata = { title: PAGE_TITLES.dashboard }

/**
 * Tela inicial da empresa (FR-061): `/{slug}` redireciona para cá. Sem filial vinculada quando o
 * cargo restringe por filial, mostra o estado de escopo vazio em vez de números.
 */
export default async function DashboardPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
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
        <div style={chartPaletteStyle(brandChartPalette(ctx.company.cores))} className="space-y-6">
            {heading}
            <DashboardView agentInUse={agentInUse} />
        </div>
    )
}
