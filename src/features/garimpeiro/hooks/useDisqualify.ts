"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { funnelKeys } from "@/features/funnel/hooks/useFunnel"
import type { DisqualifyInput, DisqualifyResult } from "../services/disqualify-service"
import type { GarimpeiroDisqualifyOptionsDto } from "../types"
import { garimpeiroKeys } from "./keys"

/** Desqualificação no funil (ZC-50): opções (ação + motivos ativos) e a mutação. */
export function useDisqualifyOptions(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: garimpeiroKeys.disqualifyOptions(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GarimpeiroDisqualifyOptionsDto>>(`/${slug}/leads/disqualify-options`)).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 30_000,
    })
}

export function useDisqualifyLead() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ leadId, input }: { leadId: string; input: DisqualifyInput }) => unwrapApi((await api.post<ApiResponse<DisqualifyResult>>(`/${slug}/leads/${leadId}/disqualify`, input)).data),
        onSuccess: (result) => {
            void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.company(slug) })
            void queryClient.invalidateQueries({ queryKey: ["client"] })
            if (result.aviso) toast.warning(result.aviso)
            else toast.success("Lead desqualificado: empresas parecidas não serão mais trazidas")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível desqualificar o lead.")),
    })
}
