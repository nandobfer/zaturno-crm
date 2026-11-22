"use client"

import axios from "axios"
import { useQuery } from "@tanstack/react-query"
import { usePathname } from "next/navigation"
import { isReservedSlug } from "@/lib/companies/reserved-slugs"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { CurrentUser } from "../types"

export const CURRENT_USER_QUERY_KEY = ["current-user"] as const

/** A resposta do `/users/me` foi "sem sessão" (401)? */
export const isUnauthenticatedError = (error: unknown): boolean => axios.isAxiosError(error) && error.response?.status === 401

/**
 * Slug da empresa da URL atual (`/{slug}/...`), ou `null` fora de uma empresa. Lido pelo 1º segmento do
 * caminho: as rotas de topo da plataforma são slugs reservados (nenhuma empresa os usa).
 */
export function companySlugOfPath(pathname: string | null | undefined): string | null {
    const first = (pathname ?? "").split("/").filter(Boolean)[0]
    return first && !isReservedSlug(first) ? first.toLowerCase() : null
}

/**
 * Usuário autenticado no Mongo (cargos, permissões efetivas e empresas vinculadas). A chave inclui o slug da
 * empresa da URL; invalidar `CURRENT_USER_QUERY_KEY` alcança todas as variações (prefixo).
 *
 * Sem sessão o `/users/me` responde 401 (`isUnauthenticatedError`) e não há nova tentativa. O estado da
 * sessão em si vem do Auth.js (`useSessionStatus`, `src/features/auth/session-client.ts`).
 */
export function useCurrentUser() {
    // Dentro de uma empresa, perfis e permissões são os válidos nela (perfil por empresa, ZC-17).
    const slug = companySlugOfPath(usePathname())
    return useQuery<CurrentUser>({
        queryKey: [...CURRENT_USER_QUERY_KEY, slug],
        queryFn: async () => {
            const { data } = await api.get<ApiResponse<CurrentUser>>("/users/me", slug ? { params: { slug } } : undefined)
            if (!data.data) throw new Error(data.error ?? "Não foi possível carregar o usuário")
            return data.data
        },
        staleTime: 1000 * 60 * 5,
        retry: (failureCount, error) => !isUnauthenticatedError(error) && failureCount < 1,
    })
}
