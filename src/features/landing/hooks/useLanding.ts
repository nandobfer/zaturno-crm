"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { LandingPublishInput } from "../schemas"
import type { LandingOverviewDto, LandingVersionDto } from "../types"
import { landingKeys } from "./landing-keys"

/** Landing Page: card da integração (vigente, histórico, ver uma versão e publicar), ZC-14. */

// Não use `/integrations/landing`: é a rota do detalhe genérico da integração (`/api/integrations/[id]`).
const BASE = "/integrations/landing/versions"

export function useLandingOverview(enabled = true) {
    return useQuery({
        queryKey: landingKeys.overview(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<LandingOverviewDto>>(BASE)).data),
    })
}

const fetchVersion = async (versao: number) => unwrapApi((await api.get<ApiResponse<LandingVersionDto>>(BASE, { params: { versao } })).data)

export function useLandingVersion(versao: number | null) {
    return useQuery({
        queryKey: landingKeys.version(versao ?? 0),
        enabled: versao !== null,
        queryFn: () => fetchVersion(versao!),
    })
}

/** Conteúdo de uma versão sob demanda (o "Restaurar no rascunho" do histórico), pelo mesmo cache do "Ver". */
export function useFetchLandingVersion() {
    const queryClient = useQueryClient()
    return (versao: number) => queryClient.fetchQuery({ queryKey: landingKeys.version(versao), queryFn: () => fetchVersion(versao) })
}

export function usePublishLanding() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: LandingPublishInput) => unwrapApi((await api.post<ApiResponse<{ versao: number }>>(BASE, input)).data),
        onSuccess: ({ versao }) => {
            toast.success(`Versão ${versao} publicada`)
            void queryClient.invalidateQueries({ queryKey: landingKeys.all })
        },
        onError: (error) => {
            toast.error(apiErrorMessage(error, "Não foi possível publicar a nova versão"))
            void queryClient.invalidateQueries({ queryKey: landingKeys.overview() })
        },
    })
}
