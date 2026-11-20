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
 * TODO(Auth.js): a sessão é deduzida da própria resposta do `/users/me` (401 = sem sessão); com o Auth.js,
 * a consulta pode esperar o estado da sessão. Ver `docs/todo-auth.md`.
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
