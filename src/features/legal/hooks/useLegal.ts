"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { LegalPublishInput } from "../schemas"
import type { LegalOverviewDto, LegalVersionDto, MyLegalDto } from "../types"
import { legalKeys } from "./legal-keys"

/** Termos e privacidade: card da integração (vigente, histórico, publicar) e tela de aceite (ZC-9). */

// Não use `/integrations/termos`: é a rota do detalhe genérico da integração (`/api/integrations/[id]`).
const BASE = "/integrations/termos/versions"

export function useLegalOverview(enabled = true) {
    return useQuery({
        queryKey: legalKeys.overview(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<LegalOverviewDto>>(BASE)).data),
    })
}

export function useLegalVersion(versao: number | null) {
    return useQuery({
        queryKey: legalKeys.version(versao ?? 0),
        enabled: versao !== null,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<LegalVersionDto>>(BASE, { params: { versao } })).data),
    })
}

export function usePublishLegal() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: LegalPublishInput) => unwrapApi((await api.post<ApiResponse<{ versao: number }>>(BASE, input)).data),
        onSuccess: ({ versao }) => {
            toast.success(`Versão ${versao} publicada`)
            void queryClient.invalidateQueries({ queryKey: legalKeys.all })
        },
        onError: (error) => {
            toast.error(apiErrorMessage(error, "Não foi possível publicar a nova versão"))
            void queryClient.invalidateQueries({ queryKey: legalKeys.overview() })
        },
    })
}

export function useMyLegal() {
    return useQuery({
        queryKey: legalKeys.mine(),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MyLegalDto>>("/users/me/terms")).data),
    })
}

export function useAcceptLegal() {
    return useMutation({
        mutationFn: async (versao: number) => unwrapApi((await api.post<ApiResponse<{ versao: number; aceitoEm: string }>>("/users/me/terms/accept", { versao })).data),
    })
}
