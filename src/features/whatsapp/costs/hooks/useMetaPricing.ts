"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { PricingSaveInput } from "../schemas"
import type { PricingTableDto } from "../types"

export const metaPricingKeys = { all: () => ["integrations", "meta", "pricing"] as const }

/** Preços por mensagem da Meta no Brasil (integração Meta › Custos, ZC-45). */
export function useMetaPricing() {
    return useQuery({
        queryKey: metaPricingKeys.all(),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PricingTableDto>>("/integrations/meta/pricing")).data),
        retry: false,
    })
}

/** "Salvar preços": novas vigências (nunca sobrescreve o passado). Quem chama confirma antes e mostra o toast. */
export function useSaveMetaPricing() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: PricingSaveInput) => unwrapApi((await api.put<ApiResponse<PricingTableDto>>("/integrations/meta/pricing", input)).data),
        onSuccess: (table) => queryClient.setQueryData(metaPricingKeys.all(), table),
    })
}
