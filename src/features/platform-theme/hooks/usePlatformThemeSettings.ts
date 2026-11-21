"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { PlatformAsset } from "@/lib/platform-theme/assets"
import type { PlatformThemeColorValues } from "../schemas"
import type { PlatformThemeSettingsDto } from "../types"
import { platformThemeKeys } from "./platform-theme-keys"

/** Tema da plataforma (Administração › Integrações › Tema). Salvar recarrega o layout para já mostrar o tema novo. */

const BASE = "/integrations/tema"

export function usePlatformThemeSettings(enabled = true) {
    return useQuery({
        queryKey: platformThemeKeys.settings(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PlatformThemeSettingsDto>>(`${BASE}/settings`)).data),
    })
}

function useAfterSave() {
    const queryClient = useQueryClient()
    const router = useRouter()
    return {
        success: (message: string) => {
            toast.success(message)
            void queryClient.invalidateQueries({ queryKey: platformThemeKeys.all })
            router.refresh()
        },
        failure: (error: unknown, fallback: string) => {
            toast.error(apiErrorMessage(error, fallback))
            void queryClient.invalidateQueries({ queryKey: platformThemeKeys.all })
        },
    }
}

export function useSavePlatformThemeColor() {
    const after = useAfterSave()
    return useMutation({
        mutationFn: async (input: PlatformThemeColorValues) => unwrapApi((await api.patch<ApiResponse<{ primaria: string | null; version: number }>>(`${BASE}/settings`, input)).data),
        onSuccess: () => after.success("Cor da plataforma atualizada"),
        onError: (error) => after.failure(error, "Não foi possível salvar a cor"),
    })
}

export function useUploadPlatformAsset(asset: PlatformAsset) {
    const after = useAfterSave()
    return useMutation({
        mutationFn: async (file: File) => {
            const form = new FormData()
            form.append("file", file)
            return unwrapApi((await api.post<ApiResponse<PlatformThemeSettingsDto>>(`${BASE}/assets/${asset}`, form)).data)
        },
        onSuccess: () => after.success("Arquivo de marca atualizado"),
        onError: (error) => after.failure(error, "Não foi possível enviar o arquivo"),
    })
}

export function useResetPlatformAsset(asset: PlatformAsset) {
    const after = useAfterSave()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.delete<ApiResponse<PlatformThemeSettingsDto>>(`${BASE}/assets/${asset}`)).data),
        onSuccess: () => after.success("Arquivo de fábrica restaurado"),
        onError: (error) => after.failure(error, "Não foi possível restaurar o arquivo"),
    })
}
