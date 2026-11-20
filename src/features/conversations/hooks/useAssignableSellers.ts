"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { AssignableSellerDto } from "../types"

export const assignableSellerKeys = {
    all: (slug: string) => ["conversations", slug, "assignable-sellers"] as const,
    list: (slug: string, ids: readonly string[]) => ["conversations", slug, "assignable-sellers", [...ids].sort()] as const,
}

/** Quem pode receber TODAS as conversas informadas (POST: a seleção não tem limite). */
export function useAssignableSellers(conversationIds: readonly string[], enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: assignableSellerKeys.list(slug, conversationIds),
        queryFn: async () => unwrapApi((await api.post<ApiResponse<AssignableSellerDto[]>>(`/${slug}/conversations/assignable-sellers`, { conversationIds })).data),
        enabled: Boolean(slug) && enabled && conversationIds.length > 0,
        placeholderData: keepPreviousData,
        staleTime: 15_000,
    })
}
