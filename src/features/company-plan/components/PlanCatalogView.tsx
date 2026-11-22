"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { LandingPlanCard } from "@/features/landing/components/LandingPlanCard"
import { MY_PLAN_PATH } from "../constants"
import { useCompanyPlanCatalog } from "../hooks/useCompanyPlan"
import { useCompanyPlanRealtime } from "../hooks/useCompanyPlanRealtime"

const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/**
 * Página de planos do app (ZC-12): o mesmo card da página inicial com os planos ativos, mais o atual (mesmo
 * descontinuado) com o selo "Plano atual" e o botão desabilitado. A contratação ainda não existe: os demais cards
 * ficam com "Em desenvolvimento", como na página inicial. O selo do destaque é o texto publicado da página inicial.
 */
export function PlanCatalogView({ featuredLabel }: { featuredLabel: string }) {
    const slug = useCompanySlug()
    const query = useCompanyPlanCatalog()
    useCompanyPlanRealtime()

    return (
        <div className="flex flex-col gap-6">
            <PageHeader title="Planos" trail={{ label: "Meu plano", href: `/${slug}${MY_PLAN_PATH}` }} description="Compare os planos disponíveis." />
            <AnimatePresence mode="wait" initial={false}>
                {query.isLoading ? (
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
                            return (
                                <li key={plan.id} data-current={current || undefined}>
                                    <LandingPlanCard
                                        plan={plan}
                                        featuredLabel={featuredLabel}
                                        badge={current ? <Lozenge appearance="information" isBold>Plano atual</Lozenge> : undefined}
                                        footer={current ? <Button disabled>Plano atual</Button> : undefined}
                                    />
                                </li>
                            )
                        })}
                    </motion.ul>
                )}
            </AnimatePresence>
        </div>
    )
}
