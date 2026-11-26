"use client"

import { useMemo, type ReactNode } from "react"
import { AppShell } from "./AppShell"
import { COMPANY_AREAS, COMPANY_NAV, CLASSIFICADOR_NAV_SECTION, withFeatures } from "../navigation"
import { useClassificadorRealtime, useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import { useStockAccess } from "@/features/stock/hooks/useStock"
import { useStockRealtime } from "@/features/stock/hooks/useStockRealtime"
import { useClientsRealtime } from "@/features/clients/hooks/useClientsRealtime"
import { useConversationAssignmentNotifications } from "@/features/conversations/hooks/useConversationAssignmentNotifications"
import { useAgentHandoffNotifications } from "@/features/sales-agent/hooks/useAgentHandoffNotifications"
import { usePortfolioNotifications } from "@/features/portfolios/hooks/usePortfolioRequests"
import { useVisitConfig, useVisitNotifications, useVisitsRealtime } from "@/features/visits/hooks/useVisits"
import { useVisitOutboxSync } from "@/features/visits/offline/useVisitOutbox"
import { useAlertSummary, useAlertsRealtime } from "@/features/alerts/hooks/useAlerts"
import { AlertsBell } from "@/features/alerts/components/bell/AlertsBell"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PlanUsageBanner } from "@/features/company-plan/components/PlanUsageBanner"
import { WhatsAppCostBanner } from "@/features/company-plan/components/WhatsAppCostBanner"
import { PlanLimitDialog } from "@/features/company-plan/components/PlanLimitDialog"

interface CompanyShellProps {
    slug: string
    companyName: string
    logoUrl: string | null
    icone?: string
    children: ReactNode
}

/** Atendimento abre com o menu recolhido e em tela cheia. */
const IMMERSIVE_HREFS = ["/atendimento"] as const

export function CompanyShell({ slug, companyName, logoUrl, icone, children }: CompanyShellProps) {
    // Na área toda: sincronizar em Configurações também desatualiza a ficha e a lista guardadas no cache.
    useClientsRealtime()
    // Aviso de conversa atribuída/transferida em qualquer tela da empresa.
    useConversationAssignmentNotifications()
    // Passagem do Agente Vendedor para o vendedor da carteira (issue #30).
    useAgentHandoffNotifications()
    // Pedidos de carteira e avisos de devolução ao Bolsão (issue #88).
    usePortfolioNotifications()
    // Agente Classificador: tempo real em toda a área e a seção do menu só com ele ligado.
    useClassificadorRealtime()
    const classificadorOn = useClassificadorStatus().data?.ativo === true
    // Estoque só no menu quando a empresa tem fonte de estoque (issue #116). A troca da fonte
    // (`data-sources-updated`) chega em qualquer tela e atualiza o menu na hora (issue #153).
    useStockRealtime()
    const stock = useStockAccess()
    // Visitas e check-in (issue #51): visita esquecida e as próprias visitas no canal pessoal, a fila do aparelho
    // (sem internet) reenviada ao voltar a conexão e o menu Visitas só com Visitas ligado.
    useVisitNotifications()
    useVisitsRealtime()
    useVisitOutboxSync()
    const visitsOn = useVisitConfig().data?.ativo === true
    // Central de alertas (#166): sino, contador do menu e tempo real em qualquer tela da empresa.
    const canSeeAlerts = usePermissions().can("alerts.view")
    const alerts = useAlertSummary(canSeeAlerts)
    useAlertsRealtime(canSeeAlerts)
    const badges = useMemo(() => (canSeeAlerts ? { alerts: alerts.data?.meus ?? 0 } : undefined), [canSeeAlerts, alerts.data?.meus])
    const sections = useMemo(
        () => withFeatures(classificadorOn ? COMPANY_NAV : COMPANY_NAV.filter((section) => section.id !== CLASSIFICADOR_NAV_SECTION), { stock: stock.enabled, visits: visitsOn }),
        [classificadorOn, stock.enabled, visitsOn],
    )
    return (
        <AppShell
            area="company"
            sections={sections}
            areas={COMPANY_AREAS}
            basePath={`/${slug}`}
            navLabel="Menu principal"
            company={{ slug, name: companyName, logoUrl, icone }}
            homeHref={`/${slug}`}
            immersiveHrefs={IMMERSIVE_HREFS}
            badges={badges}
            notifications={canSeeAlerts ? <AlertsBell /> : undefined}
            banner={
                <>
                    <PlanUsageBanner />
                    <WhatsAppCostBanner />
                </>
            }
        >
            {children}
            <PlanLimitDialog slug={slug} />
        </AppShell>
    )
}
