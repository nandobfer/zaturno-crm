"use client"

import { useMemo } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { LayoutDashboard } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { tabSwap } from "@/components/motion/presets"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useDashboardCampaignOptions, useDashboardFilters, type DashboardFilters as Filters } from "../hooks/useDashboardFilters"
import { useDashboardTab } from "../hooks/useDashboardTab"
import { useDashboardAppearanceRealtime } from "../hooks/useDashboardAppearanceRealtime"
import type { DashboardTab } from "../schemas"
import { dashboardTabs, TAB_LABEL } from "../utils/tabs"
import { BaseTab } from "./BaseTab"
import { CampaignsTab } from "./CampaignsTab"
import { CampaignReportTab } from "./campaign-report/CampaignReportTab"
import { DashboardFilters } from "./DashboardFilters"
import { DashboardTabsBar } from "./DashboardTabsBar"
import { MyDayTab } from "./MyDayTab"
import { MyResultsTab } from "./MyResultsTab"
import { ResultsTab } from "./ResultsTab"
import { SalesAgentTab } from "./sales-agent/SalesAgentTab"
import { TeamTab } from "./TeamTab"
import { guideTarget } from "@/features/guides/catalog/targets"

/**
 * Dashboard da empresa: abas por papel, cada uma no caminho (`/{empresa}/dashboard/<aba>`, ZC-27), filtros na URL
 * (comuns às abas) e a última aba lembrada entre sessões para o caminho-base.
 * `agentInUse` (resolvido no servidor): a empresa usa o Agente Vendedor, então a aba dele existe.
 */
export function DashboardView({ agentInUse = false, aba = null }: { agentInUse?: boolean; aba?: string | null }) {
    const { can, isLoading } = usePermissions()
    const tabs = useMemo(() => (isLoading ? null : dashboardTabs(can, { agentInUse })), [can, isLoading, agentInUse])
    const { active, go: selectTab } = useDashboardTab(useCompanySlug(), tabs, aba)
    useDashboardAppearanceRealtime()
    const [filters, setFilters] = useDashboardFilters()
    const campaigns = useDashboardCampaignOptions(!isLoading && can("campaigns.view"))
    const branches = useCompanyBranches("dashboard")

    if (isLoading || !tabs || (!active && tabs.length > 0)) {
        return (
            <div className="space-y-3" aria-busy="true" aria-label="Carregando dashboard">
                <Skeleton className="h-10 w-72" />
                <Skeleton className="h-12 w-full" />
            </div>
        )
    }
    if (!active) {
        return <EmptyState icon={LayoutDashboard} title="Nenhuma aba do dashboard disponível" description="Seu cargo não dá acesso às abas do dashboard. Fale com o administrador." />
    }

    return (
        <div className="space-y-3">
            <DashboardTabsBar tabs={tabs} active={active} onSelect={selectTab} />
            {/* "Por campanha" tem filtros próprios (campanha, dias, regional, filial e vendedor). */}
            {active !== "por-campanha" && (
                <div {...guideTarget("dashboard.filtros")}>
                    <DashboardFilters values={filters} onChange={setFilters} campaigns={campaigns.data ?? []} branches={branches.data ?? []} />
                </div>
            )}
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={active}
                    id="dashboard-tabpanel"
                    {...guideTarget("dashboard.painel")}
                    role="tabpanel"
                    aria-label={TAB_LABEL[active]}
                    aria-labelledby={`dashboard-tab-${active}`}
                    variants={tabSwap}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                >
                    <ActiveTab tab={active} filters={filters} onSeeCampaigns={tabs.includes("campanhas") ? () => selectTab("campanhas") : undefined} />
                </motion.div>
            </AnimatePresence>
        </div>
    )
}

function ActiveTab({ tab, filters, onSeeCampaigns }: { tab: DashboardTab; filters: Filters; onSeeCampaigns?: () => void }) {
    switch (tab) {
        case "meu-dia":
            return <MyDayTab filters={filters} />
        case "meus-resultados":
            return <MyResultsTab filters={filters} />
        case "time":
            return <TeamTab filters={filters} />
        case "resultados":
            return <ResultsTab filters={filters} onSeeCampaigns={onSeeCampaigns} />
        case "base":
            return <BaseTab filters={filters} />
        case "campanhas":
            return <CampaignsTab filters={filters} />
        case "por-campanha":
            return <CampaignReportTab />
        case "agente-vendedor":
            return <SalesAgentTab filters={filters} />
    }
}
