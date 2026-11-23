"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Briefcase, Inbox, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { MyRequestsSheet } from "@/features/portfolios/components/requests/MyRequestsSheet"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { PAGE_TAB_CLASS_NAME } from "@/features/cadastros/components/page-tabs"
import { PageTabList } from "@/components/ui/page-tab-list"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { DEFAULT_CLIENT_BOLSAO_FILTERS, useClientBolsao } from "@/features/clients/hooks/useClientBolsao"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { Skeleton } from "@/components/zaturno/skeleton"
import type { PortfolioTab as PortfolioTabValue } from "../constants"
import { usePortfolioRealtime } from "../hooks/usePortfolio"
import { usePortfolioTab } from "../hooks/usePortfolioUrlState"
import { BolsaoTab } from "./bolsao/BolsaoTab"
import { PortfolioTab } from "./PortfolioTab"
import { PAGE_TITLES } from "@/features/layout/page-titles"

/**
 * Minha carteira (issue #49): os clientes da pessoa em ordem de prioridade e, para quem tem "Ver o
 * Bolsão", a aba Bolsão com o total. Cada aba no caminho (`/{empresa}/carteira/carteira|bolsao`, ZC-27); a base
 * redireciona para a primeira e o endereço antigo `?aba=bolsao` para a do Bolsão.
 */
export function PortfolioView({ aba }: { aba: string | null }) {
    const { can } = usePermissions()
    const canBolsao = can("conversations.bolsao")
    // "Pedir mais clientes" (issue #88): no topo e, para quem não vê o Bolsão, na carteira vazia.
    const canRequestMore = can("clients.portfolio.request_more")
    const [requestsOpen, setRequestsOpen] = useState(false)
    const { active: tab, go: setTab } = usePortfolioTab(useCompanySlug(), aba)
    // Total da aba: o Bolsão inteiro da pessoa (a mesma consulta da aba sem filtros).
    const bolsao = useClientBolsao(DEFAULT_CLIENT_BOLSAO_FILTERS, canBolsao)
    const bolsaoTotal = bolsao.data?.pages[0]?.total
    usePortfolioRealtime()

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.portfolio} description="Seus clientes, com os em risco primeiro e depois os de maior importância.">
                {canRequestMore && (
                    <Button variant="outline" className="h-9 px-4" onClick={() => setRequestsOpen(true)}>
                        <UserPlus className="mr-2 h-4 w-4" aria-hidden /> Pedir mais clientes
                    </Button>
                )}
            </CadastroHeader>
            {!tab && <Skeleton shape="rect" height="24rem" />}
            {tab && (
            <Tabs value={tab} onValueChange={(value) => setTab(value as PortfolioTabValue)}>
                {canBolsao && (
                    <PageTabList label="Minha carteira" active={tab}>
                        <TabsTrigger value="carteira" className={PAGE_TAB_CLASS_NAME}>
                            <Briefcase className="h-4 w-4" aria-hidden />
                            Minha carteira
                        </TabsTrigger>
                        <TabsTrigger value="bolsao" className={PAGE_TAB_CLASS_NAME}>
                            <Inbox className="h-4 w-4" aria-hidden />
                            Bolsão
                            {bolsaoTotal !== undefined && (
                                <span className="rounded-full bg-background/20 px-1.5 text-xs font-semibold tabular-nums" aria-label={`${bolsaoTotal} clientes`}>
                                    <AnimatedNumber value={bolsaoTotal} />
                                </span>
                            )}
                        </TabsTrigger>
                    </PageTabList>
                )}
                <AnimatePresence mode="wait" initial={false}>
                    {tab === "carteira" && (
                        <TabsContent value="carteira" key="carteira" className={canBolsao ? "mt-4" : "mt-0"}>
                            <motion.div {...tabMotionProps}>
                                <PortfolioTab onOpenBolsao={canBolsao ? () => setTab("bolsao") : undefined} onRequestMore={canRequestMore ? () => setRequestsOpen(true) : undefined} />
                            </motion.div>
                        </TabsContent>
                    )}
                    {canBolsao && tab === "bolsao" && (
                        <TabsContent value="bolsao" key="bolsao" className="mt-4">
                            <motion.div {...tabMotionProps}>
                                <BolsaoTab />
                            </motion.div>
                        </TabsContent>
                    )}
                </AnimatePresence>
            </Tabs>
            )}
            {canRequestMore && <MyRequestsSheet open={requestsOpen} onOpenChange={setRequestsOpen} />}
        </div>
    )
}
