"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { SignupSettingsDto, SignupSettingsInput } from "@/features/auth/services/signup-settings"

/** Perfil padrão dos novos usuários (Administração › Integrações › Autenticação). */

const BASE = "/integrations/auth/settings"
export const signupSettingsKey = ["integrations", "auth", "settings"] as const

export function useSignupSettings(enabled = true) {
    return useQuery({ queryKey: signupSettingsKey, enabled, queryFn: async () => unwrapApi((await api.get<ApiResponse<SignupSettingsDto>>(BASE)).data) })
}

export function useSaveSignupSettings() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: SignupSettingsInput) => unwrapApi((await api.patch<ApiResponse<{ defaultRoleId: string | null; version: number }>>(BASE, input)).data),
        onSuccess: () => {
            toast.success("Perfil padrão atualizado")
            void queryClient.invalidateQueries({ queryKey: signupSettingsKey })
        },
        onError: (error) => {
            toast.error(apiErrorMessage(error, "Não foi possível salvar o perfil padrão"))
            void queryClient.invalidateQueries({ queryKey: signupSettingsKey })
        },
    })
}
