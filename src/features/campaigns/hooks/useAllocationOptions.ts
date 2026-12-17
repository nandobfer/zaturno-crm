"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { SALES_AGENT_SETTINGS_EVENT } from "@/features/sales-agent/constants"
import type { AllocationOptionsDto } from "../types"

export const allocationOptionsKey = (slug: string) => ["campaigns", slug, "allocation-options"] as const

/**
 * Formas de alocação da etapa Agenda (ZC-90): "Agente Atendente" só com o agente ligado e a IA disponível. Ligar ou
 * desligar o agente (`sales-agent-settings-updated`) refaz a leitura.
 */
export function useAllocationOptions() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [SALES_AGENT_SETTINGS_EVENT]: () => void queryClient.invalidateQueries({ queryKey: allocationOptionsKey(slug) }) })
    return useQuery({
        queryKey: allocationOptionsKey(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AllocationOptionsDto>>(`/${slug}/campaigns/allocation-options`)).data),
        enabled: Boolean(slug),
    })
}
