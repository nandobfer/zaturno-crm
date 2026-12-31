"use client"

import { useMemo } from "react"
import { Activity, ClipboardList, Globe, Link2, Megaphone, MonitorSmartphone, SlidersHorizontal } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { visibleScreenTabs } from "@/features/layout/tabs/screen-tabs"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { MARKETING_SETTINGS_TABS, settingsPath, type MarketingSettingsSubTab } from "@/features/settings/tabs"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useMarketingRealtime } from "../../hooks/useMarketing"
import { MarketingGoogleAdsTab } from "../google-ads/MarketingGoogleAdsTab"
import { MetaLeadAdsTab } from "../meta-lead-ads/MetaLeadAdsTab"
import { MarketingLinksTab } from "../links/MarketingLinksTab"
import { MetaWebTab } from "../meta-web/MetaWebTab"
import { MetaWhatsAppTab } from "../meta-whatsapp/MetaWhatsAppTab"
import { MarketingSitesTab } from "../sites/MarketingSitesTab"
import { MarketingConversionsTab } from "./MarketingConversionsTab"
import { MarketingGeneralTab } from "./MarketingGeneralTab"

const ICONS = { geral: SlidersHorizontal, conversoes: Activity, "formularios-meta": ClipboardList, sites: Globe, links: Link2, "meta-ads": MonitorSmartphone, "meta-whatsapp": Megaphone, "google-ads": Megaphone } as const
const TABS: IntegrationTabDef<MarketingSettingsSubTab>[] = MARKETING_SETTINGS_TABS.map(({ id, label }) => ({ id, label, icon: ICONS[id] }))

/** Configurações › Marketing: Geral (ZC-93), Conversões (ZC-95), Sites e formulários e Gerador de links (ZC-94), Meta Ads (ZC-99), Meta Ads — WhatsApp (ZC-100), Formulários da Meta (ZC-96) e Google Ads (ZC-98), cada uma no caminho; sem sub-aba, abre a primeira que a pessoa pode ver. */
export function MarketingSettingsTab() {
    useMarketingRealtime()
    const { canAny, isLoading } = usePermissions()
    const visible = useMemo(() => (isLoading ? null : visibleScreenTabs<MarketingSettingsSubTab>(MARKETING_SETTINGS_TABS, canAny)), [canAny, isLoading])
    const route = useTabRoute<MarketingSettingsSubTab>(settingsPath(useCompanySlug(), "marketing"), visible)
    const tab = route.active
    if (!tab) return <Skeleton shape="rect" height="16rem" />
    return (
        <IntegrationTabs tabs={TABS.filter((item) => visible?.includes(item.id))} active={tab} onSelect={route.go} pendingTab={null} onConfirmDiscard={() => undefined} onCancelDiscard={() => undefined} label="Seções do Marketing" idPrefix="marketing">
            {tab === "geral" && <MarketingGeneralTab />}
            {tab === "conversoes" && <MarketingConversionsTab />}
            {tab === "sites" && <MarketingSitesTab />}
            {tab === "links" && <MarketingLinksTab />}
            {tab === "meta-ads" && <MetaWebTab />}
            {tab === "meta-whatsapp" && <MetaWhatsAppTab />}
            {tab === "google-ads" && <MarketingGoogleAdsTab />}
            {tab === "formularios-meta" && <MetaLeadAdsTab />}
        </IntegrationTabs>
    )
}
