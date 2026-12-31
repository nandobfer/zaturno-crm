"use client"

import { Activity, ClipboardList, Globe, Link2, Megaphone, SlidersHorizontal } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { MARKETING_SETTINGS_TABS, settingsPath, type MarketingSettingsSubTab } from "@/features/settings/tabs"
import { useMarketingRealtime } from "../../hooks/useMarketing"
import { MetaLeadAdsTab } from "../meta-lead-ads/MetaLeadAdsTab"
import { MarketingLinksTab } from "../links/MarketingLinksTab"
import { MetaWhatsAppTab } from "../meta-whatsapp/MetaWhatsAppTab"
import { MarketingSitesTab } from "../sites/MarketingSitesTab"
import { MarketingConversionsTab } from "./MarketingConversionsTab"
import { MarketingGeneralTab } from "./MarketingGeneralTab"

const ICONS = { geral: SlidersHorizontal, conversoes: Activity, "formularios-meta": ClipboardList, sites: Globe, links: Link2, "meta-whatsapp": Megaphone } as const
const TABS: IntegrationTabDef<MarketingSettingsSubTab>[] = MARKETING_SETTINGS_TABS.map((tab) => ({ ...tab, icon: ICONS[tab.id] }))
const TAB_IDS = TABS.map((tab) => tab.id)

/** Configurações › Marketing: Geral (ZC-93), Conversões (ZC-95), Sites e formulários e Gerador de links (ZC-94), Meta Ads — WhatsApp (ZC-100) e Formulários da Meta (ZC-96), cada uma no caminho; sem sub-aba, abre Geral. */
export function MarketingSettingsTab() {
    useMarketingRealtime()
    const route = useTabRoute<MarketingSettingsSubTab>(settingsPath(useCompanySlug(), "marketing"), TAB_IDS)
    const tab = route.active
    if (!tab) return <Skeleton shape="rect" height="16rem" />
    return (
        <IntegrationTabs tabs={TABS} active={tab} onSelect={route.go} pendingTab={null} onConfirmDiscard={() => undefined} onCancelDiscard={() => undefined} label="Seções do Marketing" idPrefix="marketing">
            {tab === "geral" && <MarketingGeneralTab />}
            {tab === "conversoes" && <MarketingConversionsTab />}
            {tab === "sites" && <MarketingSitesTab />}
            {tab === "links" && <MarketingLinksTab />}
            {tab === "meta-whatsapp" && <MetaWhatsAppTab />}
            {tab === "formularios-meta" && <MetaLeadAdsTab />}
        </IntegrationTabs>
    )
}
