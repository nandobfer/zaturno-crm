"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { PerfixOverviewDto, PerfixRoleDto } from "../server/status"
import type { PerfixVersionDto } from "../version"

/** Leitura da integração Perfix (Administração › Integrações › Perfix). */

export const perfixKeys = {
    overview: ["integrations", "perfix", "overview"] as const,
    version: ["integrations", "perfix", "version"] as const,
    companyRoles: (companyId: string) => ["integrations", "perfix", "company-roles", companyId] as const,
}

export function usePerfixOverview() {
    return useQuery({ queryKey: perfixKeys.overview, queryFn: async () => unwrapApi((await api.get<ApiResponse<PerfixOverviewDto>>("/integrations/perfix/visao-geral")).data) })
}

export function usePerfixVersion() {
    // A verificação do GitHub fica 1 h em cache no servidor.
    return useQuery({ queryKey: perfixKeys.version, staleTime: 5 * 60_000, queryFn: async () => unwrapApi((await api.get<ApiResponse<PerfixVersionDto>>("/integrations/perfix/versao")).data) })
}

export function usePerfixCompanyRoles(companyId: string | null) {
    return useQuery({
        queryKey: perfixKeys.companyRoles(companyId ?? ""),
        enabled: Boolean(companyId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PerfixRoleDto[]>>(`/integrations/perfix/empresas/${companyId}/perfis`)).data),
    })
}
