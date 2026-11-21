"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { PlansUpdateInput } from "../schemas"
import type { PlansSettingsDto } from "../types"
import { plansKeys } from "./plans-keys"

/** Planos da página inicial (Administração › Integrações › Planos, ZC-9). */

const BASE = "/integrations/planos/settings"

export function usePlansSettings(enabled = true) {
    return useQuery({
        queryKey: plansKeys.settings(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PlansSettingsDto>>(BASE)).data),
    })
}

export function useSavePlans() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: PlansUpdateInput) => unwrapApi((await api.put<ApiResponse<PlansSettingsDto>>(BASE, input)).data),
        onSuccess: (data) => {
            toast.success("Planos salvos")
            queryClient.setQueryData(plansKeys.settings(), data)
        },
        onError: (error) => {
            toast.error(apiErrorMessage(error, "Não foi possível salvar os planos"))
            void queryClient.invalidateQueries({ queryKey: plansKeys.all })
        },
    })
}
