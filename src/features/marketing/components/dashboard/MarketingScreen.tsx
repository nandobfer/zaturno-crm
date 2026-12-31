import { notFound } from "next/navigation"
import { getCompanyContext } from "@/lib/auth/server"
import { companyChartStyle } from "@/lib/companies/chart-palette"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { ProvisionalHome } from "@/features/layout/components/ProvisionalHome"
import { Panel } from "./Panel"
export async function MarketingScreen({ slug }: { slug: string }) {
    const ctx = await getCompanyContext(slug)
    if (!ctx) notFound()
    if (!ctx.can("marketing.view") || !ctx.can("funnel.view")) return null
    const scopes = await Promise.all([ctx.scope("marketing.view"), ctx.scope("funnel.view")])
    const empty = scopes.some((s) => !s.allowed || Object.values(s.dimensions).some((d) => d?.kind === "values" && !d.values.length))
    return (
        <div style={companyChartStyle(ctx.company.cores)} className="space-y-6">
            <PageHeader title="Marketing" description="Da entrada do lead à venda, acompanhe as origens e confira as entregas às plataformas." />
            {empty ? <ProvisionalHome companyName={ctx.company.nome} emptyScope /> : <Panel slug={slug} />}
        </div>
    )
}
