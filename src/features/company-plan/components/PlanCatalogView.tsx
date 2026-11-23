"use client"

import { useEffect, useRef } from "react"
import { useSearchParams } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { LandingPlanCard } from "@/features/landing/components/LandingPlanCard"
import { hasSubscribeFooter, PlanSubscribeFooter } from "@/features/billing/components/PlanSubscribeFooter"
import { SubscribeFlowDialogs } from "@/features/billing/components/SubscribeFlowDialogs"
import { useBillingState } from "@/features/billing/hooks/useBilling"
import { useSubscribeFlow } from "@/features/billing/hooks/useSubscribeFlow"
import { pricedCycles, subscribeFooterState } from "@/features/billing/utils/subscribe-footer"
import { MY_PLAN_PATH } from "../constants"
import { useCompanyPlanCatalog } from "../hooks/useCompanyPlan"
import { useCompanyPlanRealtime } from "../hooks/useCompanyPlanRealtime"

const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/**
 * Página de planos do app (ZC-12): o mesmo card da página inicial com os planos ativos, mais o atual (mesmo
 * descontinuado) com o selo "Plano atual". Com o pagamento disponível e permissão (ZC-23), os planos pagos têm o botão de
 * assinar, que leva ao checkout ou à troca. `?assinar={plano}&ciclo={ciclo}` (vindo de `/assinar`) abre o fluxo sozinho.
 */
export function PlanCatalogView({ featuredLabel }: { featuredLabel: string }) {
    const slug = useCompanySlug()
    const query = useCompanyPlanCatalog()
    const billing = useBillingState()
    const flow = useSubscribeFlow(billing.data)
    const search = useSearchParams()
    const autoStarted = useRef(false)
    useCompanyPlanRealtime()

    const seatsHref = `/${slug}${MY_PLAN_PATH}#usuarios`

    // Chegou de `/assinar`: abre o fluxo do plano e ciclo pedidos (uma vez), depois limpa a URL.
    useEffect(() => {
        if (autoStarted.current || !query.data || !billing.data) return
        const planoId = search.get("assinar")
        const ciclo = search.get("ciclo")
        if (!planoId) return
        autoStarted.current = true
        window.history.replaceState(null, "", window.location.pathname)
        const plan = query.data.planos.find((item) => item.id === planoId)
        if (!plan || plan.id === query.data.atualId || !billing.data.disponivel || !billing.data.podeGerenciar) return
        if (ciclo === "mensal" || ciclo === "anual") flow.chooseCycle(plan, ciclo)
        else flow.start(plan)
    }, [billing.data, flow, query.data, search])

    return (
        <div className="flex flex-col gap-6">
            <PageHeader title="Planos" trail={{ label: "Meu plano", href: `/${slug}${MY_PLAN_PATH}` }} description="Compare os planos disponíveis." />
            <AnimatePresence mode="wait" initial={false}>
                {query.isLoading || billing.isLoading ? (
                    <motion.div key="loading" {...fade} className="grid gap-300 md:grid-cols-2 xl:grid-cols-3">
                        <Skeleton shape="rect" height="20rem" />
                        <Skeleton shape="rect" height="20rem" />
                        <Skeleton shape="rect" height="20rem" />
                    </motion.div>
                ) : query.isError || !query.data ? (
                    <motion.div key="error" {...fade}>
                        <ErrorState title="Não foi possível carregar os planos" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                    </motion.div>
                ) : query.data.planos.length === 0 ? (
                    <motion.div key="empty" {...fade}>
                        <EmptyState icon="file-text" title="Nenhum plano disponível" description="A plataforma ainda não cadastrou planos." />
                    </motion.div>
                ) : (
                    <motion.ul key="ok" {...fade} className="grid gap-300 md:grid-cols-2 xl:grid-cols-3" aria-label="Planos">
                        {query.data.planos.map((plan) => {
                            const current = plan.id === query.data.atualId
                            const kind = subscribeFooterState({
                                disponivel: billing.data?.disponivel ?? false,
                                ciclosComPreco: pricedCycles(plan),
                                visitante: false,
                                podeGerenciar: billing.data?.podeGerenciar ?? false,
                                emVigor: current,
                                vagasCompradas: (billing.data?.vagas.length ?? 0) > 0,
                            })
                            return (
                                <li key={plan.id} data-current={current || undefined}>
                                    <LandingPlanCard
                                        plan={plan}
                                        featuredLabel={featuredLabel}
                                        badge={current ? <Lozenge appearance="information" isBold>Plano atual</Lozenge> : undefined}
                                        footer={
                                            hasSubscribeFooter(kind) ? (
                                                <PlanSubscribeFooter
                                                    kind={kind}
                                                    label={query.data.textoBotao}
                                                    destaque={plan.destaque}
                                                    seatsHref={seatsHref}
                                                    onSubscribe={() => flow.start(plan)}
                                                />
                                            ) : undefined
                                        }
                                    />
                                </li>
                            )
                        })}
                    </motion.ul>
                )}
            </AnimatePresence>
            <SubscribeFlowDialogs flow={flow} billing={billing.data} />
        </div>
    )
}
