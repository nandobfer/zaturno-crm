"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { usePlansSettings } from "@/features/plans/hooks/usePlans"
import { usePlansRealtime } from "@/features/plans/hooks/usePlansRealtime"
import { cardMotion } from "../detail/draft"
import { PlansEditor } from "./PlansEditor"

/**
 * Integração "Planos" (ZC-9): os planos da página inicial, com preço, período e benefícios. Só os ativos aparecem, na
 * ordem da lista; o botão de cada card na página inicial está "Em desenvolvimento".
 */
export function PlansSettingsCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.planos.view")
    const canEdit = can("integrations.planos.edit")
    const query = usePlansSettings(allowed)
    usePlansRealtime(allowed)
    if (!allowed) return null

    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
            <Card title="Planos da página inicial" description="Preço, período e benefícios de cada plano. Só os ativos aparecem, nesta ordem.">
                <AnimatePresence mode="wait" initial={false}>
                    {query.isLoading ? (
                        <motion.div key="loading">
                            <Skeleton shape="rect" height="12rem" />
                        </motion.div>
                    ) : query.isError || !query.data ? (
                        <motion.div key="error">
                            <ErrorState title="Não foi possível carregar os planos" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                        </motion.div>
                    ) : (
                        <motion.div key={`ok-${query.data.version}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                            <PlansEditor key={query.data.version} settings={query.data} canEdit={canEdit} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </Card>
        </motion.div>
    )
}
