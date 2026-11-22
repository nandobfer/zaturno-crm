"use client"

import { Skeleton } from "@/components/zaturno/skeleton"
import { PlanUsageRow } from "@/features/company-plan/components/PlanUsageRow"
import { useCompanyPlanRealtime } from "@/features/company-plan/hooks/useCompanyPlanRealtime"
import { useOwnBranchUsage } from "../../hooks/useCompanies"

/**
 * Filiais ativas / limite do plano, acima da lista de filiais em Cadastros › Empresa (ZC-17). Mesma contagem do
 * bloqueio (filial inativa não ocupa vaga); atualiza por tempo real quando o consumo ou o plano mudam.
 */
export function OwnBranchUsage({ slug }: { slug: string }) {
    const usage = useOwnBranchUsage(slug)
    useCompanyPlanRealtime()
    if (usage.isLoading) return <Skeleton shape="rect" height="2.5rem" />
    // Sem o indicador, a lista continua utilizável; o bloqueio é sempre do servidor (409 + aviso global).
    if (!usage.data) return null
    return (
        <ul aria-label="Filiais no plano" className="flex flex-col">
            <PlanUsageRow item={usage.data.item} limiares={usage.data.limiares} />
        </ul>
    )
}
