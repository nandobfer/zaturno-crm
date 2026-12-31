"use client"

import { useEffect, type ComponentType } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { BarChart3, Bell, Bot, Briefcase, ClipboardList, Database, FileSignature, Megaphone, MessageCircle, Package, Award, Pickaxe, Sparkles, Target, type LucideIcon } from "lucide-react"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/zaturno/empty-state"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { visibleScreenTabs } from "@/features/layout/tabs/screen-tabs"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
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
import { ClassificadorSettingsTab } from "@/features/classificador/components/settings/ClassificadorSettingsTab"
import { MarketingSettingsTab } from "@/features/marketing/components/settings/MarketingSettingsTab"
import { GarimpeiroSettingsTab } from "@/features/garimpeiro/components/settings/GarimpeiroSettingsTab"
import { useGarimpeiroSettings } from "@/features/garimpeiro/hooks/useGarimpeiro"
import { PortfolioSettingsTab } from "@/features/agenda/components/settings/PortfolioSettingsTab"
import { PAGE_TAB_CLASS_NAME } from "@/features/cadastros/components/page-tabs"
import { PageTabList } from "@/components/ui/page-tab-list"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { SETTINGS_SUB_TABS, SETTINGS_TABS, settingsPath, type SettingsTab } from "../tabs"

const ICONS: Record<SettingsTab, LucideIcon> = {
    whatsapp: MessageCircle,
    fontes: Database,
    ficha: ClipboardList,
    produtos: Package,
    dashboards: BarChart3,
    metas: Target,
    publicos: Sparkles,
    alertas: Bell,
    carteira: Briefcase,
    vendas: FileSignature,
    agente: Bot,
    classificador: Award,
    marketing: Megaphone,
    garimpeiro: Pickaxe,
}

/** Conteúdo de cada aba; as de sub-abas recebem a sub-aba do caminho. */
const PANELS: Record<SettingsTab, ComponentType> = {
    whatsapp: WhatsAppSettingsTab,
    fontes: DataSourcesTab,
    ficha: ClientProfileTab,
    produtos: ProductSettingsTab,
    dashboards: DashboardsSettingsTab,
    metas: GoalTypesTab,
    publicos: AudiencePresetsTab,
    alertas: AlertSettingsTab,
    carteira: PortfolioSettingsTab,
    vendas: SalesSettingsTab,
    agente: SalesAgentSettingsTab,
    classificador: ClassificadorSettingsTab,
    marketing: MarketingSettingsTab,
    garimpeiro: GarimpeiroSettingsTab,
}

/**
 * Configurações da empresa (ZC-27): cada aba tem caminho próprio, visível pela permissão. O caminho-base, aba
 * desconhecida ou sem permissão redirecionam para a primeira aba visível; o endereço antigo `?secao=<aba>` redireciona
 * para o caminho da aba. Trocar de aba muda a URL e o histórico (voltar e avançar trocam de aba); as sub-abas
 * (`/{empresa}/configuracoes/whatsapp/templates`) são lidas do caminho pela própria aba.
 */
export function SettingsView() {
    const { can, canAny, isLoading } = usePermissions()
    const slug = useCompanySlug()
    // Agente Garimpeiro (ZC-50): com o global desligado, a aba some para quem não administra a IA.
    const garimpeiro = useGarimpeiroSettings(!isLoading && can("garimpeiro.view") && !can("integrations.ai.view"))
    const hideGarimpeiro = garimpeiro.data ? !garimpeiro.data.global : false
    const visible = isLoading ? null : visibleScreenTabs(SETTINGS_TABS, canAny).filter((id) => !(id === "garimpeiro" && hideGarimpeiro))
    const { active: tab, rest, go } = useTabRoute<SettingsTab>(settingsPath(slug), visible, { legacyParam: "secao" })
    // Sub-aba em aba que não tem sub-abas: volta para a própria aba.
    const stray = tab && rest.length > 0 && !SETTINGS_SUB_TABS[tab] ? settingsPath(slug, tab) : null
    useEffect(() => {
        if (stray) window.history.replaceState(null, "", stray)
    }, [stray])

    const Panel = tab ? PANELS[tab] : null

    return (
        <div className="space-y-3">
            <PageHeader title={PAGE_TITLES.settings} description="Preferências da empresa, como o número de WhatsApp usado nas conversas, de onde vêm os dados, os campos da ficha do cliente, as condições de pagamento dos produtos, o que os dashboards contam, as metas das campanhas, os alertas, os tipos de compromisso da Agenda e os modelos de proposta." />

            {visible && visible.length === 0 ? (
                <EmptyState icon="shield-check" title="Nenhuma configuração disponível" description="O seu perfil não tem acesso a nenhuma aba das Configurações desta empresa. Fale com quem administra o CRM." />
            ) : !tab || !visible || stray ? (
                <div className="space-y-3" aria-busy="true">
                    <Skeleton shape="rect" height="2.5rem" />
                    <Skeleton shape="rect" height="12rem" />
                </div>
            ) : (
                <Tabs value={tab} onValueChange={(value) => go(value as SettingsTab)}>
                    <PageTabList label="Configurações" active={tab}>
                        {SETTINGS_TABS.filter((item) => visible.includes(item.id)).map((item) => {
                            const Icon = ICONS[item.id]
                            return (
                                <TabsTrigger key={item.id} value={item.id} className={PAGE_TAB_CLASS_NAME}>
                                    <Icon className="h-4 w-4" aria-hidden />
                                    {item.label}
                                </TabsTrigger>
                            )
                        })}
                    </PageTabList>
                    <AnimatePresence mode="wait" initial={false}>
                        {Panel && (
                            <TabsContent value={tab} className="mt-4" key={tab}>
                                <motion.div {...tabMotionProps}>
                                    <Panel />
                                </motion.div>
                            </TabsContent>
                        )}
                    </AnimatePresence>
                </Tabs>
            )}
        </div>
    )
}
