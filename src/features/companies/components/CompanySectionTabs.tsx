"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { TabsPanel } from "@/components/zaturno/tabs"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { companyTabGuideId } from "@/features/guides/catalog/targets"
import { COMPANY_TABS, type CompanyTab } from "../constants"

/** Abas do cadastro da empresa (`COMPANY_TABS`), cada uma no caminho (`.../empresa/tema`, ZC-27). */
export { COMPANY_TABS, type CompanyTab }

const ALL_TABS: readonly CompanyTab[] = COMPANY_TABS.map((tab) => tab.id)

/** Itens do `Tabs` para as abas visíveis. */
export function companyTabItems(visible: readonly CompanyTab[] = ALL_TABS) {
    return COMPANY_TABS.filter((tab) => visible.includes(tab.id)).map(({ id, label, icon }) => ({ value: id, label, icon, guide: companyTabGuideId(id) }))
}

/**
 * Aba do caminho (`<basePath>/<aba>`); a base, a aba fora das visíveis e o endereço antigo `?aba=` redirecionam para a
 * primeira visível (ou a pedida). `visible` é `null` enquanto as permissões carregam; `basePath` `null` desliga (empresa
 * nova, sem abas).
 */
export function useCompanyTab(basePath: string | null, visible: readonly CompanyTab[] | null = ALL_TABS) {
    const route = useTabRoute<CompanyTab>(basePath ?? "", basePath ? visible : null, { legacyParam: "aba" })
    return [route.active, route.go] as const
}

export function CompanyTabPanel({ tab, active, standalone, children }: { tab: CompanyTab; active: CompanyTab; standalone: boolean; children: ReactNode }) {
    const panel = (
        <motion.div
            hidden={tab !== active}
            initial={false}
            animate={tab === active ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="flex flex-col gap-6"
            {...(standalone && { role: "tabpanel" })}
        >
            {children}
        </motion.div>
    )
    if (standalone) return panel
    // Sempre montado (forceMount): o painel fora da aba ativa fica só escondido (hidden).
    return (
        <TabsPanel value={tab} forceMount asChild>
            {panel}
        </TabsPanel>
    )
}
