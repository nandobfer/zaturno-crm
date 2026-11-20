"use client"

import { useEffect, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse, PaginatedResponse } from "@/lib/types/api"
import type { ViewAsBranchOption, ViewAsRoleOption, ViewAsUserOption } from "../schemas"

/** Atraso da busca de usuários (ms). */
export const VIEW_AS_SEARCH_DEBOUNCE_MS = 300

export const viewAsKeys = {
    all: ["view-as"] as const,
    roles: () => [...viewAsKeys.all, "roles"] as const,
    branches: (slug: string) => [...viewAsKeys.all, "branches", slug] as const,
    users: (term: string) => [...viewAsKeys.all, "users", term] as const,
}

/** Perfis ativos para simular (só o administrador real monta o seletor). */
export function useViewAsRoles(enabled: boolean) {
    return useQuery<ViewAsRoleOption[]>({
        queryKey: viewAsKeys.roles(),
        queryFn: async ({ signal }) => {
            const { data } = await api.get<ApiResponse<ViewAsRoleOption[]>>("/view-as/roles", { signal })
            return data.data ?? []
        },
        enabled,
        staleTime: 60_000,
        retry: 1,
    })
}

/** Filiais ativas da empresa atual (etapa "Escolha a filial"). */
export function useViewAsBranches(slug: string | null, enabled: boolean) {
    return useQuery<ViewAsBranchOption[]>({
        queryKey: viewAsKeys.branches(slug ?? ""),
        queryFn: async ({ signal }) => {
            const { data } = await api.get<ApiResponse<ViewAsBranchOption[]>>("/view-as/branches", { params: { slug }, signal })
            return data.data ?? []
        },
        enabled: enabled && Boolean(slug),
        staleTime: 60_000,
        retry: 1,
    })
}

/** Valor que só muda depois de `delay` ms sem novas alterações. */
export function useDebouncedValue<T>(value: T, delay: number): T {
    const [debounced, setDebounced] = useState(value)
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay)
        return () => clearTimeout(timer)
    }, [value, delay])
    return debounced
}

/**
 * Busca de usuários ativos (servidor, sem acento nem maiúsculas). Debounce na digitação e
 * cancelamento da consulta anterior (o `signal` do TanStack Query aborta a requisição velha).
 */
export function useViewAsUsers(term: string, enabled: boolean) {
    const debounced = useDebouncedValue(term.trim(), VIEW_AS_SEARCH_DEBOUNCE_MS)
    const query = useQuery<{ items: ViewAsUserOption[]; total: number }>({
        queryKey: viewAsKeys.users(debounced),
        queryFn: async ({ signal }) => {
            const { data } = await api.get<PaginatedResponse<ViewAsUserOption>>("/view-as/users", { params: debounced ? { q: debounced } : {}, signal })
            return { items: data.data ?? [], total: data.pagination?.total ?? 0 }
        },
        enabled,
        placeholderData: keepPreviousData,
        staleTime: 30_000,
        retry: 1,
    })
    return { ...query, term: debounced, isDebouncing: debounced !== term.trim() }
}
