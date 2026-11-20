"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { PurchaseWindowUpdate } from "../schemas"
import type { PurchaseStatusSettingsDto } from "../types"
import { clientKeys, unwrapApi } from "./useClients"

/** Sob `["clients", slug]`: o tempo real dos clientes (`purchase-status-updated`) refaz junto. */
export const purchaseStatusKey = (slug: string) => [...clientKeys.all(slug), "purchase-status"] as const

/** Card "Situação de compra" (aba "Ficha do cliente"): regra da empresa e das filiais. */
export function usePurchaseStatusSettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: purchaseStatusKey(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PurchaseStatusSettingsDto>>(`/${slug}/settings/purchase-status`)).data),
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Grava a regra (empresa ou filial); lista e fichas refazem com a situação recalculada. */
export function useUpdatePurchaseWindow() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: PurchaseWindowUpdate) => unwrapApi((await api.put<ApiResponse<PurchaseStatusSettingsDto>>(`/${slug}/settings/purchase-status`, input)).data),
        onSuccess: (settings) => {
            queryClient.setQueryData(purchaseStatusKey(slug), settings)
            void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
        },
    })
}
