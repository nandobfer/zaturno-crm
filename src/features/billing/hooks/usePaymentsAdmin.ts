"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { PlanProductsDto } from "../types"

/** Bloco de produtos do card de Planos (ZC-23); as telas da integração Pagamentos são do módulo da biblioteca. */
export const paymentsKeys = {
    all: ["payments-admin"] as const,
    products: () => [...paymentsKeys.all, "products"] as const,
}

export function usePlanProducts(enabled = true) {
    return useQuery({
        queryKey: paymentsKeys.products(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PlanProductsDto>>("/integrations/planos/products")).data),
    })
}

export function useSyncProducts() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ criados: number; arquivados: number; falhas: { motivo: string }[] }>>("/integrations/planos/products/sync")).data),
        onSuccess: (data) => {
            if (data.falhas.length > 0) toast.error(`${data.falhas.length} produto(s) com falha: ${data.falhas[0]!.motivo}`)
            else toast.success(`Produtos sincronizados (${data.criados} criado(s), ${data.arquivados} arquivado(s))`)
            void queryClient.invalidateQueries({ queryKey: paymentsKeys.products() })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível sincronizar os produtos")),
    })
}
