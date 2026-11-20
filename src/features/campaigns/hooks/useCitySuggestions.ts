"use client"

import { useEffect, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CitySuggestion } from "../types"

const DEBOUNCE_MS = 250

/** Sugestões de cidade (base de clientes da empresa) enquanto o usuário digita; a partir de 2 letras. */
export function useCitySuggestions(term: string, ufs: readonly string[] = [], enabled = true) {
    const slug = useCompanySlug()
    const [debounced, setDebounced] = useState(term.trim())

    useEffect(() => {
        const timer = setTimeout(() => setDebounced(term.trim()), DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [term])

    const ufsParam = [...ufs].sort().join(",")
    return useQuery({
        queryKey: ["campaigns", slug, "city-suggestions", debounced, ufsParam],
        queryFn: async () =>
            unwrapApi((await api.get<ApiResponse<CitySuggestion[]>>(`/${slug}/campaigns/city-suggestions`, { params: { q: debounced, ...(ufsParam ? { ufs: ufsParam } : {}) } })).data),
        enabled: Boolean(slug) && enabled && debounced.length >= 2,
        placeholderData: keepPreviousData,
        staleTime: 60_000,
    })
}
