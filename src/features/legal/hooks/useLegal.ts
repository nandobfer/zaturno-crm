"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MyLegalDto } from "../types"
import { legalKeys } from "./legal-keys"

/** Termos e privacidade: tela de aceite (ZC-9); o card da integração é do módulo da biblioteca. */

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
