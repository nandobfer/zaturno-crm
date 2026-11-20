"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api, { apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { putBlob } from "@/features/learning/utils/upload"
import { MAX_PHOTO_BYTES, PHOTO_INVALID, PHOTO_MIMES } from "../constants"
import type { MyProfileData } from "../schemas"
import type { CurrentUser } from "../types"
import { CURRENT_USER_QUERY_KEY } from "./useCurrentUser"

/** "Meu perfil" (#298): grava e já reflete no usuário atual (avatar e nome da barra superior). */

function unwrap<T>(data: ApiResponse<T>): T {
    if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

function usePatchCurrentUser() {
    const queryClient = useQueryClient()
    return (patch: Partial<CurrentUser>) =>
        queryClient.setQueriesData<CurrentUser>({ queryKey: CURRENT_USER_QUERY_KEY }, (current) => (current ? { ...current, ...patch } : current))
}

export function useSaveMyProfile() {
    const patch = usePatchCurrentUser()
    return useMutation({
        mutationFn: async ({ dados }: { dados: MyProfileData }) =>
            unwrap((await api.put<ApiResponse<{ nome: string; telefone: string }>>("/users/me/profile", dados)).data),
        onSuccess: (saved) => {
            patch(saved)
            toast.success("Dados salvos")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar os seus dados.")),
    })
}

/** Erro do arquivo antes de enviar (o servidor repete a regra), ou `null`. */
export function photoFileError(file: File): string | null {
    return (PHOTO_MIMES as readonly string[]).includes(file.type) && file.size > 0 && file.size <= MAX_PHOTO_BYTES ? null : PHOTO_INVALID
}

export function useMyPhoto() {
    const patch = usePatchCurrentUser()
    const upload = useMutation({
        mutationFn: async (file: File) => {
            const invalid = photoFileError(file)
            if (invalid) throw new Error(invalid)
            const { uploadUrl, key } = unwrap((await api.post<ApiResponse<{ uploadUrl: string; key: string }>>("/users/me/photo", { acao: "presign", mimeType: file.type, tamanho: file.size })).data)
            await putBlob(uploadUrl, file, { contentType: file.type })
            return unwrap((await api.post<ApiResponse<{ fotoUrl: string }>>("/users/me/photo", { acao: "confirm", key })).data)
        },
        onSuccess: ({ fotoUrl }) => {
            patch({ fotoUrl })
            toast.success("Foto atualizada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível enviar a foto.")),
    })
    const remove = useMutation({
        mutationFn: async () => unwrap((await api.delete<ApiResponse<{ fotoUrl: string }>>("/users/me/photo")).data),
        onSuccess: () => {
            patch({ fotoUrl: "" })
            toast.success("Foto removida")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível remover a foto.")),
    })
    return { upload, remove }
}
