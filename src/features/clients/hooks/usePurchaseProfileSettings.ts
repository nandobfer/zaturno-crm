"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { PurchaseProfileInput } from "../schemas"
import type { PurchaseProfileSettingsDto } from "../types"
import { clientKeys, unwrapApi } from "./useClients"

/** Sob `["clients", slug]`: o tempo real dos clientes (`purchase-profile-updated`) refaz junto. */
export const purchaseProfileKey = (slug: string) => [...clientKeys.all(slug), "purchase-profile"] as const

/** Card "Perfil de compra" (aba "Ficha do cliente"): as tags da empresa. */
export function usePurchaseProfileSettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: purchaseProfileKey(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PurchaseProfileSettingsDto>>(`/${slug}/settings/purchase-profile`)).data),
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Grava a configuração; lista, fichas e funil refazem com as tags recalculadas. */
export function useUpdatePurchaseProfile() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: PurchaseProfileInput) => unwrapApi((await api.put<ApiResponse<PurchaseProfileSettingsDto>>(`/${slug}/settings/purchase-profile`, input)).data),
        onSuccess: (settings) => {
            queryClient.setQueryData(purchaseProfileKey(slug), settings)
            void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
        },
    })
}
