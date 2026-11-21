"use client"

import axios from "axios"
import { useQuery } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { CurrentUser } from "../types"

export const CURRENT_USER_QUERY_KEY = ["current-user"] as const

/** A resposta do `/users/me` foi "sem sessão" (401)? */
export const isUnauthenticatedError = (error: unknown): boolean => axios.isAxiosError(error) && error.response?.status === 401

/**
 * Usuário autenticado no Mongo (cargos, permissões efetivas e empresas vinculadas).
 *
 * Sem sessão o `/users/me` responde 401 (`isUnauthenticatedError`) e não há nova tentativa. O estado da
 * sessão em si vem do Auth.js (`useSessionStatus`, `src/features/auth/session-client.ts`).
 */
export function useCurrentUser() {
    return useQuery<CurrentUser>({
        queryKey: CURRENT_USER_QUERY_KEY,
        queryFn: async () => {
            const { data } = await api.get<ApiResponse<CurrentUser>>("/users/me")
            if (!data.data) throw new Error(data.error ?? "Não foi possível carregar o usuário")
            return data.data
        },
        staleTime: 1000 * 60 * 5,
        retry: (failureCount, error) => !isUnauthenticatedError(error) && failureCount < 1,
    })
}
