"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { CepAddress } from "@/lib/cep"

/**
 * Busca do CEP sob demanda (quando o usuário termina de digitar), com cache do TanStack Query:
 * o mesmo CEP não é consultado de novo. Reativo não serve aqui — abrir a edição de um cliente com
 * CEP não pode sobrescrever o endereço gravado.
 */
export function useCepLookup() {
    const queryClient = useQueryClient()
    const [isLoading, setLoading] = useState(false)

    const lookup = async (cep: string): Promise<CepAddress> => {
        setLoading(true)
        try {
            return await queryClient.fetchQuery({
                queryKey: ["cep", cep],
                queryFn: async () => {
                    const { data } = await api.get<ApiResponse<CepAddress>>(`/cep/${cep}`)
                    if (!data.success || !data.data) throw new Error(data.error ?? "Resposta inválida")
                    return data.data
                },
                staleTime: Infinity,
                retry: false,
            })
        } finally {
            setLoading(false)
        }
    }

    return { lookup, isLoading }
}
