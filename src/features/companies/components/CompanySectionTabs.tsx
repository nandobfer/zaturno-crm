"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { TabsPanel } from "@/components/zaturno/tabs"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"

/**
 * Abas do cadastro da empresa, as MESMAS na Administração (`/administracao/empresas/{id}`) e na própria empresa
 * (Cadastros › Empresa, ZC-17): Dados gerais, Tema, Regionais e Filiais, com a aba na URL (`?aba=`).
 */
export const COMPANY_TABS = [
    { id: "dados", label: "Dados gerais", icon: "building-2" },
    { id: "tema", label: "Tema", icon: "palette" },
    { id: "regionais", label: "Regionais", icon: "map" },
    { id: "filiais", label: "Filiais", icon: "map-pin" },
] as const
export type CompanyTab = (typeof COMPANY_TABS)[number]["id"]

const TAB_DEFAULTS: { aba: CompanyTab } = { aba: "dados" }
const TAB_SCHEMA: UrlFilterSchema<{ aba: CompanyTab }> = { aba: urlFilterCodecs.string<CompanyTab>(COMPANY_TABS.map((tab) => tab.id)) }

/** Itens do `Tabs` para as abas visíveis. */
export function companyTabItems(visible: readonly CompanyTab[] = COMPANY_TABS.map((tab) => tab.id)) {
    return COMPANY_TABS.filter((tab) => visible.includes(tab.id)).map(({ id, label, icon }) => ({ value: id, label, icon }))
}

/** Aba da URL; fora das visíveis, cai na primeira visível. */
export function useCompanyTab(visible: readonly CompanyTab[] = COMPANY_TABS.map((tab) => tab.id)) {
    const [{ aba }, setFilters] = useUrlFilters(TAB_DEFAULTS, TAB_SCHEMA)
    const active: CompanyTab = visible.includes(aba) ? aba : (visible[0] ?? "dados")
    return [active, (tab: CompanyTab) => setFilters({ aba: tab })] as const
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
