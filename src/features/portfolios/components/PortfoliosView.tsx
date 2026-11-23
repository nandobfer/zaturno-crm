"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarRange, ClipboardList, Inbox, Users } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { PageTabList } from "@/components/ui/page-tab-list"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { PAGE_TAB_CLASS_NAME } from "@/features/cadastros/components/page-tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { DEFAULT_CLIENT_BOLSAO_FILTERS, useClientBolsao } from "@/features/clients/hooks/useClientBolsao"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { BolsaoTab } from "@/features/portfolio/components/bolsao/BolsaoTab"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { Skeleton } from "@/components/zaturno/skeleton"
import type { PortfoliosTab } from "../constants"
import { usePending, usePortfoliosRealtime } from "../hooks/usePortfolios"
import { usePortfoliosTab } from "../hooks/usePortfoliosUrlState"
import { PortfolioClientsTab } from "./clients/PortfolioClientsTab"
import { CoveragesTab } from "./coverages/CoveragesTab"
import { PendingTab } from "./pending/PendingTab"

function Count({ value, label }: { value: number | undefined; label: string }) {
    if (value === undefined) return null
    return (
        <span className="rounded-full bg-background/20 px-1.5 text-xs font-semibold tabular-nums" aria-label={`${value} ${label}`}>
            <AnimatedNumber value={value} />
        </span>
    )
}

function Panel({ value, children }: { value: PortfoliosTab; children: ReactNode }) {
    return (
        <TabsContent value={value} key={value} className="mt-4">
            <motion.div {...tabMotionProps}>{children}</motion.div>
        </TabsContent>
    )
}

/**
 * Tela Carteiras (issue #88), no menu Vendas, para quem gere carteira (`portfolios.view`): clientes das
 * filiais (gerente) ou da empresa toda (Diretoria) com a transferência em lote, as coberturas, as
 * pendências (perto de voltar ao Bolsão e pedidos) e o Bolsão. Cada aba no caminho (`/{empresa}/carteiras/<aba>`,
 * ZC-27); a base e o endereço antigo `?aba=` redirecionam. Troca animada.
 */
export function PortfoliosView({ aba }: { aba: string | null }) {
    const { can } = usePermissions()
    const canBolsao = can("conversations.bolsao")
    const { active: tab, go: setTab } = usePortfoliosTab(useCompanySlug(), aba)
    const pending = usePending()
    const bolsao = useClientBolsao(DEFAULT_CLIENT_BOLSAO_FILTERS, canBolsao)
    usePortfoliosRealtime()
    const pendingTotal = pending.data ? pending.data.pedidos.length + pending.data.pertoDoBolsaoTotal : undefined

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.portfolios} description="Redistribua clientes, cubra carteiras e decida os pedidos dos vendedores das suas filiais." />
            {!tab && <Skeleton shape="rect" height="24rem" />}
            {tab && (
            <Tabs value={tab} onValueChange={(value) => setTab(value as PortfoliosTab)}>
                <PageTabList label="Carteiras" active={tab}>
                    <TabsTrigger value="clientes" className={PAGE_TAB_CLASS_NAME}>
                        <Users className="h-4 w-4" aria-hidden /> Clientes
                    </TabsTrigger>
                    <TabsTrigger value="coberturas" className={PAGE_TAB_CLASS_NAME}>
                        <CalendarRange className="h-4 w-4" aria-hidden /> Coberturas
                    </TabsTrigger>
                    <TabsTrigger value="pendencias" className={PAGE_TAB_CLASS_NAME}>
                        <ClipboardList className="h-4 w-4" aria-hidden /> Pendências <Count value={pendingTotal} label="pendências" />
                    </TabsTrigger>
                    {canBolsao && (
                        <TabsTrigger value="bolsao" className={PAGE_TAB_CLASS_NAME}>
                            <Inbox className="h-4 w-4" aria-hidden /> Bolsão <Count value={bolsao.data?.pages[0]?.total} label="clientes" />
                        </TabsTrigger>
                    )}
                </PageTabList>
                <AnimatePresence mode="wait" initial={false}>
                    {tab === "clientes" && (
                        <Panel value="clientes">
                            <PortfolioClientsTab />
                        </Panel>
                    )}
                    {tab === "coberturas" && (
                        <Panel value="coberturas">
                            <CoveragesTab />
                        </Panel>
                    )}
                    {tab === "pendencias" && (
                        <Panel value="pendencias">
                            <PendingTab />
                        </Panel>
                    )}
                    {canBolsao && tab === "bolsao" && (
                        <Panel value="bolsao">
                            <BolsaoTab management />
                        </Panel>
                    )}
                </AnimatePresence>
            </Tabs>
            )}
        </div>
    )
}
