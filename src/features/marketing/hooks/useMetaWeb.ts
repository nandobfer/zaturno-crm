"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { WebConnectionCreateData, WebConnectionTestInput, WebConnectionUpdateData } from "../conversions/destinations/meta-web/schemas"
import type { MetaWebConnectionDto, MetaWebOptionsDto, MetaWebTestDto } from "../conversions/destinations/meta-web/types"
import type { MetaDiagnosticsDto } from "../conversions/destinations/meta-whatsapp/types"
import { marketingKeys } from "./useMarketing"

/** Vínculos da Meta Ads para sites e eventos do CRM (ZC-99), sob `marketingKeys.all`: o tempo real do módulo já os refaz. */
export const metaWebKeys = {
    all: (slug: string) => [...marketingKeys.all(slug), "meta-ads"] as const,
    list: (slug: string) => [...marketingKeys.all(slug), "meta-ads", "list"] as const,
    options: (slug: string) => [...marketingKeys.all(slug), "meta-ads", "options"] as const,
    diagnostics: (slug: string, id: string) => [...marketingKeys.all(slug), "meta-ads", "diagnostics", id] as const,
}

const base = (slug: string) => `/${slug}/marketing/meta-ads/connections`

export function useMetaWebConnections(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: metaWebKeys.list(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MetaWebConnectionDto[]>>(base(slug))).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useMetaWebOptions() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: metaWebKeys.options(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MetaWebOptionsDto>>(`${base(slug)}/options`)).data),
        enabled: Boolean(slug),
    })
}

export function useMetaWebDiagnostics(id: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: metaWebKeys.diagnostics(slug, id),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MetaDiagnosticsDto>>(`${base(slug)}/${id}/diagnostics`)).data),
        enabled: Boolean(slug && id),
    })
}

function useConnectionMutation<Input, Output>(run: (path: string, input: Input) => Promise<{ data: ApiResponse<Output> }>) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: Input) => unwrapApi((await run(base(slug), input)).data),
        // Também no erro: o conflito de revisão pede a versão nova.
        onSettled: () => queryClient.invalidateQueries({ queryKey: metaWebKeys.all(slug) }),
    })
}

type Revision = { id: string; revisao: number }

export const useCreateMetaWeb = () => useConnectionMutation<WebConnectionCreateData, MetaWebConnectionDto>((path, input) => api.post(path, input))
export const useUpdateMetaWeb = () => useConnectionMutation<WebConnectionUpdateData & { id: string }, MetaWebConnectionDto>((path, { id, ...input }) => api.patch(`${path}/${id}`, input))
export const useReconnectMetaWeb = () => useConnectionMutation<Revision & { credencial: string }, MetaWebConnectionDto>((path, { id, ...input }) => api.post(`${path}/${id}/reconnect`, input))
export const useVerifyMetaWeb = () => useConnectionMutation<string, MetaWebConnectionDto>((path, id) => api.post(`${path}/${id}/verify`, {}))
export const useTestMetaWeb = () => useConnectionMutation<WebConnectionTestInput & { id: string }, MetaWebTestDto>((path, { id, ...input }) => api.post(`${path}/${id}/test`, input))
export const useMetaWebMode = () => useConnectionMutation<Revision & { acao: "activate" | "pause" | "revoke" }, MetaWebConnectionDto>(async (path, { id, revisao, acao }) => {
    if (acao !== "activate") return api.post(`${path}/${id}/${acao}`, { revisao })
    // Só o clique em "Ativar transmissão" pede a prova da confirmação.
    const { confirmacao } = unwrapApi((await api.post<ApiResponse<{ confirmacao: string }>>(`${path}/${id}/activate/confirmation`, { revisao })).data)
    return api.post(`${path}/${id}/activate`, { revisao, confirmacao })
})
