"use client"

import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useAssignLeads } from "@/features/funnel/hooks/useFunnelMutations"
import type { TeamDto } from "../types"
import type { DashboardFilters } from "./useDashboardFilters"
import { dashboardKeys, useDashboardQuery } from "./useDashboardQuery"

/** Time (FR-066): cartões com itens, vendedores e leads sem responsável. */
export function useTeam(filters: DashboardFilters) {
    return useDashboardQuery<TeamDto>("team", filters)
}

/**
 * Atribui um lead sem responsável sem sair do dashboard: some da lista na hora (resposta
 * otimista), volta em falha (o `useAssignLeads` mostra o toast) e o Time é recarregado.
 */
export function useAssignUnassignedLead() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const assign = useAssignLeads()
    const teamKey = dashboardKeys.endpoint(slug, "team")

    const run = async (leadId: string, responsavelId: string, responsavelNome: string | null) => {
        await queryClient.cancelQueries({ queryKey: teamKey })
        const snapshot = queryClient.getQueriesData<TeamDto>({ queryKey: teamKey })
        for (const [key, team] of snapshot) {
            if (team) queryClient.setQueryData<TeamDto>(key, { ...team, leadsSemResponsavel: team.leadsSemResponsavel.filter((lead) => lead.leadId !== leadId) })
        }
        try {
            await assign.mutateAsync({ leadIds: [leadId], responsavelId, responsavelNome })
            toast.success(responsavelNome ? `Lead atribuído a ${responsavelNome}` : "Lead atribuído")
        } catch {
            for (const [key, team] of snapshot) queryClient.setQueryData(key, team)
        } finally {
            void queryClient.invalidateQueries({ queryKey: teamKey })
        }
    }

    return { assign: run, isPending: assign.isPending }
}
