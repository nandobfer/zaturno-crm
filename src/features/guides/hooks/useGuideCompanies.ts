"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { guidesKeys } from "./guides-keys"

/**
 * Empresas que o editor acessa (prévia e seleção nas telas de empresa). Rota do CRM acrescentada ao módulo `/guias`
 * (`/api/integrations/guides/empresas`); o resto da administração dos guias usa os hooks do módulo.
 */
export function useGuideCompanies(enabled: boolean) {
    return useQuery({
        queryKey: [...guidesKeys.admin(), "companies"],
        enabled,
        staleTime: 5 * 60_000,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<{ id: string; slug: string; nome: string }[]>>("/integrations/guides/empresas")).data),
    })
}
