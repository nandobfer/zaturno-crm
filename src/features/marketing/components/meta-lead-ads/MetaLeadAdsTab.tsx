"use client"

import { ErrorState } from "@/components/feedback/ErrorState"
import { Alert } from "@/components/zaturno/alert"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useLeadAdsOverview, useMetaLeadAdsRealtime } from "../../hooks/useMetaLeadAds"
import { ConversionLeadsSection } from "../meta-conversion-leads/ConversionLeadsSection"
import { MetaFormsCard } from "./MetaFormsCard"
import { MetaPagesCard } from "./MetaPagesCard"
import { MetaReceiptsCard } from "./MetaReceiptsCard"

/** Configurações › Marketing › Formulários da Meta (ZC-96): páginas, formulários e recebimentos. */
export function MetaLeadAdsTab() {
    const { can } = usePermissions()
    return (
        <div className="space-y-4">
            {(can("marketing.view") || can("marketing.configure")) && <Intake />}
            <ConversionLeadsSection />
        </div>
    )
}

function Intake() {
    useMetaLeadAdsRealtime()
    const overview = useLeadAdsOverview()
    const { can } = usePermissions()
    if (overview.isLoading) {
        return (
            <div className="space-y-3" aria-busy="true">
                <Skeleton shape="rect" height="8rem" />
                <Skeleton shape="rect" height="12rem" />
            </div>
        )
    }
    if (overview.isError || !overview.data)
        return (
            <ErrorState
                title="Não foi possível carregar os formulários da Meta"
                description={apiErrorMessage(overview.error, "Tente novamente.")}
                onRetry={() => void overview.refetch()}
            />
        )
    const canConfigure = overview.data.podeConfigurar
    return (
        <div className="space-y-4">
            {overview.data.indisponivel && <Alert appearance="warning">{overview.data.indisponivel}</Alert>}
            <MetaPagesCard overview={overview.data} canConfigure={canConfigure} />
            {overview.data.paginas.length > 0 && <MetaFormsCard canConfigure={canConfigure} />}
            {overview.data.paginas.length > 0 && can("marketing.view") && <MetaReceiptsCard />}
        </div>
    )
}
