"use client"

import { useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { BarChart3, Bell, Bot, Briefcase, ClipboardList, Database, FileSignature, MessageCircle, Package, Pickaxe, Sparkles, Target } from "lucide-react"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { ClientProfileTab } from "@/features/custom-fields/components/settings/ClientProfileTab"
import { ProductSettingsTab } from "@/features/products/components/settings/ProductSettingsTab"
import { DashboardsSettingsTab } from "./dashboards/DashboardsSettingsTab"
import { DataSourcesTab } from "./data-sources/DataSourcesTab"
import { GoalTypesTab } from "./goals/GoalTypesTab"
import { AudiencePresetsTab } from "@/features/audience-presets/components/AudiencePresetsTab"
import { AlertSettingsTab } from "@/features/alerts/components/settings/AlertSettingsTab"
import { WhatsAppSettingsTab } from "./whatsapp/WhatsAppSettingsTab"
import { SalesSettingsTab } from "@/features/proposals/components/settings/SalesSettingsTab"
import { SalesAgentSettingsTab } from "@/features/sales-agent/components/settings/SalesAgentSettingsTab"
import { GarimpeiroSettingsTab } from "@/features/garimpeiro/components/settings/GarimpeiroSettingsTab"
import { PortfolioSettingsTab } from "@/features/agenda/components/settings/PortfolioSettingsTab"
import { PAGE_TAB_CLASS_NAME } from "@/features/cadastros/components/page-tabs"
import { PageTabList } from "@/components/ui/page-tab-list"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"

const SETTINGS_TAB_CLASS_NAME = PAGE_TAB_CLASS_NAME

type SettingsTab = "whatsapp" | "fontes" | "ficha" | "produtos" | "dashboards" | "metas" | "publicos" | "alertas" | "carteira" | "vendas" | "agente" | "garimpeiro"

/**
 * Configurações da empresa: container de abas ("WhatsApp", "Fontes de dados", "Ficha do cliente", "Produtos", "Dashboards", "Metas", "Públicos prontos", "Alertas", "Carteira", "Vendas", "Agente Vendedor", "Agente Garimpeiro"), cada aba por permissão.
 * `?secao=` abre a aba pedida quando ela é visível (ex.: `?secao=fontes`, link "Ir para Fontes de dados").
 */
export function SettingsView() {
    const { can } = usePermissions()
    const canViewWhatsApp = can("settings.whatsapp.view")
    const canViewSources = can("settings.datasources.view")
    const canViewProfile = can("settings.clientprofile.view")
    const canViewProducts = can("settings.products.view")
    const canViewDashboards = can("settings.dashboards.view")
    const canViewGoals = can("settings.goals.view")
    const canEditAudiences = can("settings.audiences.edit")
    const canViewAlerts = can("settings.alerts.view")
    const canViewPortfolio = can("settings.portfolio.view")
    const canViewSales = can("settings.sales.view")
    const canConfigureAgent = can("sales_agent.configure")
    const canConfigureGarimpeiro = can("garimpeiro.configure")
    const visible: Record<SettingsTab, boolean> = {
        whatsapp: canViewWhatsApp,
        fontes: canViewSources,
        ficha: canViewProfile,
        produtos: canViewProducts,
        dashboards: canViewDashboards,
        metas: canViewGoals,
        publicos: canEditAudiences,
        alertas: canViewAlerts,
        carteira: canViewPortfolio,
        vendas: canViewSales,
        agente: canConfigureAgent,
        garimpeiro: canConfigureGarimpeiro,
    }
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const secao = searchParams?.get("secao") ?? null
    const requested = secao && secao in visible && visible[secao as SettingsTab] ? (secao as SettingsTab) : null
    const [chosen, setTab] = useState<SettingsTab | null>(null)
    // Um novo `?secao=` (link de outra aba) vale sobre a escolha anterior; tirar o `?secao=` (troca de aba à mão) mantém a escolha.
    const [lastSecao, setLastSecao] = useState(secao)
    if (secao !== lastSecao) {
        setLastSecao(secao)
        if (secao) setTab(null)
    }
    // Sem escolha, abre a aba pedida ou a primeira que a pessoa pode ver.
    const tab: SettingsTab =
        chosen ??
        requested ??
        (canViewWhatsApp ? "whatsapp" : canViewSources ? "fontes" : canViewProfile ? "ficha" : canViewProducts ? "produtos" : canViewDashboards ? "dashboards" : canViewGoals ? "metas" : canEditAudiences ? "publicos" : canViewAlerts ? "alertas" : canViewPortfolio ? "carteira" : canViewSales ? "vendas" : canConfigureAgent ? "agente" : "garimpeiro")

    return (
        <div className="space-y-3">
            <PageHeader title={PAGE_TITLES.settings} description="Preferências da empresa, como o número de WhatsApp usado nas conversas, de onde vêm os dados, os campos da ficha do cliente, as condições de pagamento dos produtos, o que os dashboards contam, as metas das campanhas, os alertas, os tipos de compromisso da Agenda e os modelos de proposta." />

            <Tabs
                value={tab}
                onValueChange={(value) => {
                    setTab(value as SettingsTab)
                    // Trocar de aba à mão tira o `?secao=`: o próximo link para a mesma seção volta a abri-la.
                    if (secao) {
                        const params = new URLSearchParams(searchParams?.toString() ?? "")
                        params.delete("secao")
                        const query = params.toString()
                        router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false })
                    }
                }}
            >
                <PageTabList label="Configurações" active={tab}>
                    {canViewWhatsApp && (
                        <TabsTrigger value="whatsapp" className={SETTINGS_TAB_CLASS_NAME}>
                            <MessageCircle className="h-4 w-4" aria-hidden />
                            WhatsApp
                        </TabsTrigger>
                    )}
                    {canViewSources && (
                        <TabsTrigger value="fontes" className={SETTINGS_TAB_CLASS_NAME}>
                            <Database className="h-4 w-4" aria-hidden />
                            Fontes de dados
                        </TabsTrigger>
                    )}
                    {canViewProfile && (
                        <TabsTrigger value="ficha" className={SETTINGS_TAB_CLASS_NAME}>
                            <ClipboardList className="h-4 w-4" aria-hidden />
                            Ficha do cliente
                        </TabsTrigger>
                    )}
                    {canViewProducts && (
                        <TabsTrigger value="produtos" className={SETTINGS_TAB_CLASS_NAME}>
                            <Package className="h-4 w-4" aria-hidden />
                            Produtos
                        </TabsTrigger>
                    )}
                    {canViewDashboards && (
                        <TabsTrigger value="dashboards" className={SETTINGS_TAB_CLASS_NAME}>
                            <BarChart3 className="h-4 w-4" aria-hidden />
                            Dashboards
                        </TabsTrigger>
                    )}
                    {canViewGoals && (
                        <TabsTrigger value="metas" className={SETTINGS_TAB_CLASS_NAME}>
                            <Target className="h-4 w-4" aria-hidden />
                            Metas
                        </TabsTrigger>
                    )}
                    {canEditAudiences && (
                        <TabsTrigger value="publicos" className={SETTINGS_TAB_CLASS_NAME}>
                            <Sparkles className="h-4 w-4" aria-hidden />
                            Públicos prontos
                        </TabsTrigger>
                    )}
                    {canViewAlerts && (
                        <TabsTrigger value="alertas" className={SETTINGS_TAB_CLASS_NAME}>
                            <Bell className="h-4 w-4" aria-hidden />
                            Alertas
                        </TabsTrigger>
                    )}
                    {canViewPortfolio && (
                        <TabsTrigger value="carteira" className={SETTINGS_TAB_CLASS_NAME}>
                            <Briefcase className="h-4 w-4" aria-hidden />
                            Carteira
                        </TabsTrigger>
                    )}
                    {canViewSales && (
                        <TabsTrigger value="vendas" className={SETTINGS_TAB_CLASS_NAME}>
                            <FileSignature className="h-4 w-4" aria-hidden />
                            Vendas
                        </TabsTrigger>
                    )}
                    {canConfigureAgent && (
                        <TabsTrigger value="agente" className={SETTINGS_TAB_CLASS_NAME}>
                            <Bot className="h-4 w-4" aria-hidden />
                            {SALES_AGENT_NAME}
                        </TabsTrigger>
                    )}
                    {canConfigureGarimpeiro && (
                        <TabsTrigger value="garimpeiro" className={SETTINGS_TAB_CLASS_NAME}>
                            <Pickaxe className="h-4 w-4" aria-hidden />
                            Agente Garimpeiro
                        </TabsTrigger>
                    )}
                </PageTabList>
                <AnimatePresence mode="wait" initial={false}>
                    {canViewWhatsApp && tab === "whatsapp" && (
                        <TabsContent value="whatsapp" className="mt-4" key="whatsapp">
                            <motion.div {...tabMotionProps}>
                                <WhatsAppSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewSources && tab === "fontes" && (
                        <TabsContent value="fontes" className="mt-4" key="fontes">
                            <motion.div {...tabMotionProps}>
                                <DataSourcesTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewProfile && tab === "ficha" && (
                        <TabsContent value="ficha" className="mt-4" key="ficha">
                            <motion.div {...tabMotionProps}>
                                <ClientProfileTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewProducts && tab === "produtos" && (
                        <TabsContent value="produtos" className="mt-4" key="produtos">
                            <motion.div {...tabMotionProps}>
                                <ProductSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewDashboards && tab === "dashboards" && (
                        <TabsContent value="dashboards" className="mt-4" key="dashboards">
                            <motion.div {...tabMotionProps}>
                                <DashboardsSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewGoals && tab === "metas" && (
                        <TabsContent value="metas" className="mt-4" key="metas">
                            <motion.div {...tabMotionProps}>
                                <GoalTypesTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canEditAudiences && tab === "publicos" && (
                        <TabsContent value="publicos" className="mt-4" key="publicos">
                            <motion.div {...tabMotionProps}>
                                <AudiencePresetsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewAlerts && tab === "alertas" && (
                        <TabsContent value="alertas" className="mt-4" key="alertas">
                            <motion.div {...tabMotionProps}>
                                <AlertSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewPortfolio && tab === "carteira" && (
                        <TabsContent value="carteira" className="mt-4" key="carteira">
                            <motion.div {...tabMotionProps}>
                                <PortfolioSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canViewSales && tab === "vendas" && (
                        <TabsContent value="vendas" className="mt-4" key="vendas">
                            <motion.div {...tabMotionProps}>
                                <SalesSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canConfigureAgent && tab === "agente" && (
                        <TabsContent value="agente" className="mt-4" key="agente">
                            <motion.div {...tabMotionProps}>
                                <SalesAgentSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canConfigureGarimpeiro && tab === "garimpeiro" && (
                        <TabsContent value="garimpeiro" className="mt-4" key="garimpeiro">
                            <motion.div {...tabMotionProps}>
                                <GarimpeiroSettingsTab />
                            </motion.div>
                        </TabsContent>
                    )}
                </AnimatePresence>
            </Tabs>
        </div>
    )
}
