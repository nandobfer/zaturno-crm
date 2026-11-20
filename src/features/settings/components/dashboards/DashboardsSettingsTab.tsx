"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useDashboardSettings, useDashboardSettingsRealtime } from "../../hooks/useDashboardSettings"
import { SalesAgentDashboardCard } from "./SalesAgentDashboardCard"
import { UndeliveredDeadlineCard } from "./UndeliveredDeadlineCard"
import { VolumeIndicatorsCard } from "./VolumeIndicatorsCard"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/** Aba "Dashboards" das configurações: o que os relatórios contam, definido pela própria empresa. */
export function DashboardsSettingsTab() {
    const { can } = usePermissions()
    const canEdit = can("settings.dashboards.edit")
    const settings = useDashboardSettings()
    useDashboardSettingsRealtime()

    return (
        <AnimatePresence mode="wait" initial={false}>
            {settings.isLoading ? (
                <motion.div key="loading" {...fade} className="space-y-3" aria-busy="true" aria-label="Carregando configurações dos dashboards">
                    <Skeleton className="h-40 w-full" />
                    <Skeleton className="h-28 w-full" />
                </motion.div>
            ) : settings.isError || !settings.data ? (
                <motion.div key="error" {...fade}>
                    <ErrorState title="Não foi possível carregar as configurações dos dashboards" description={apiErrorMessage(settings.error, "Tente novamente.")} onRetry={() => void settings.refetch()} />
                </motion.div>
            ) : (
                <motion.div key="content" {...fade} className="space-y-3">
                    <VolumeIndicatorsCard settings={settings.data} canEdit={canEdit} />
                    <UndeliveredDeadlineCard settings={settings.data} canEdit={canEdit} />
                    {/* Só para quem usa o agente (a aba do dashboard também só aparece assim). */}
                    {settings.data.agenteEmUso && <SalesAgentDashboardCard settings={settings.data} canEdit={canEdit} />}
                </motion.div>
            )}
        </AnimatePresence>
    )
}
