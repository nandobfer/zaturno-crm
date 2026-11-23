"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { MY_PLAN_CATALOG_PATH } from "../constants"
import { useCompanyPlanOverview } from "../hooks/useCompanyPlan"
import { useCompanyPlanRealtime } from "../hooks/useCompanyPlanRealtime"
import { PlanSeatsBlock } from "./PlanSeatsBlock"
import { BillingDataCard } from "@/features/billing/components/BillingDataCard"
import { BillingNotices } from "@/features/billing/components/BillingNotices"
import { PaymentReturnNotice } from "@/features/billing/components/PaymentReturnNotice"
import { useBillingState } from "@/features/billing/hooks/useBilling"
import { PlanSummaryCard } from "./PlanSummaryCard"
import { PlanUsageRow } from "./PlanUsageRow"

const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/**
 * Meu plano (ZC-12): o plano da empresa, o ciclo atual, o consumo de cada recurso e o bloco Usuários. Tempo real. Com a
 * cobrança (ZC-23): avisos da assinatura, retorno do checkout, vagas adicionais e dados de cobrança.
 */
export function MyPlanView() {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const canManage = can("company_plan.manage")
    const query = useCompanyPlanOverview()
    const billing = useBillingState()
    useCompanyPlanRealtime()
    const data = query.data
    const search = useSearchParams()
    const [returnIntent, setReturnIntent] = useState(() => (search.get("pagamento") === "retorno" ? search.get("intencao") : null))

    // O retorno do checkout fica só no estado: a URL volta a ser a do Meu plano (o aviso não reaparece ao recarregar).
    useEffect(() => {
        if (search.get("pagamento")) window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`)
    }, [search])

    return (
        <div className="flex flex-col gap-6">
            <PageHeader title="Meu plano" description="O plano da empresa e quanto de cada recurso já foi usado no ciclo atual." />
            <AnimatePresence mode="wait" initial={false}>
                {query.isLoading ? (
                    <motion.div key="loading" {...fade} className="flex flex-col gap-300" data-testid="my-plan-loading">
                        <Skeleton shape="rect" height="10rem" />
                        <Skeleton shape="rect" height="16rem" />
                    </motion.div>
                ) : query.isError || !data ? (
                    <motion.div key="error" {...fade}>
                        <ErrorState title="Não foi possível carregar o seu plano" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                    </motion.div>
                ) : !data.plano ? (
                    <motion.div key="empty" {...fade}>
                        <EmptyState icon="file-text" title="Nenhum plano cadastrado" description="A plataforma ainda não cadastrou planos. Enquanto isso, nenhum recurso tem limite." />
                    </motion.div>
                ) : (
                    <motion.div key="ok" {...fade} className="flex flex-col gap-300">
                        {returnIntent && <PaymentReturnNotice intencaoId={returnIntent} onDismiss={() => setReturnIntent(null)} />}
                        {billing.data && <BillingNotices billing={billing.data} />}
                        <PlanSummaryCard overview={data} catalogHref={`/${slug}${MY_PLAN_CATALOG_PATH}`} canManage={canManage} billing={billing.data} />
                        <Card title="Recursos" headingLevel={2} description="Ao chegar a 100%, o recurso fica bloqueado até o próximo ciclo ou até a troca de plano.">
                            <ul className="flex flex-col gap-200" aria-label="Consumo do plano">
                                {data.uso.map((item) => (
                                    <PlanUsageRow key={item.feature} item={item} limiares={data.limiares} />
                                ))}
                            </ul>
                        </Card>
                        <PlanSeatsBlock overview={data} billing={billing.data} canManage={canManage} />
                        {billing.data && (billing.data.dadosCobranca || billing.data.disponivel) && <BillingDataCard data={billing.data.dadosCobranca} canManage={canManage} />}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
