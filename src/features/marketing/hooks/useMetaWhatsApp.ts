"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ConnectionCreateData, ConnectionTestInput, ConnectionUpdateData } from "../conversions/destinations/meta-whatsapp/schemas"
import type { MetaConnectionDto, MetaConnectionOptionsDto, MetaDiagnosticsDto, MetaTestDto } from "../conversions/destinations/meta-whatsapp/types"
import { marketingKeys } from "./useMarketing"

/** Vínculos da Meta Ads — WhatsApp (ZC-100), sob `marketingKeys.all`: o tempo real do módulo já os refaz. */
export const metaWhatsAppKeys = {
    all: (slug: string) => [...marketingKeys.all(slug), "meta-whatsapp"] as const,
    list: (slug: string) => [...marketingKeys.all(slug), "meta-whatsapp", "list"] as const,
    options: (slug: string) => [...marketingKeys.all(slug), "meta-whatsapp", "options"] as const,
    diagnostics: (slug: string, id: string) => [...marketingKeys.all(slug), "meta-whatsapp", "diagnostics", id] as const,
}

const base = (slug: string) => `/${slug}/marketing/meta-whatsapp/connections`

export function useMetaConnections(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: metaWhatsAppKeys.list(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MetaConnectionDto[]>>(base(slug))).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useMetaConnectionOptions() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: metaWhatsAppKeys.options(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MetaConnectionOptionsDto>>(`${base(slug)}/options`)).data),
        enabled: Boolean(slug),
    })
}

export function useMetaDiagnostics(id: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: metaWhatsAppKeys.diagnostics(slug, id),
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
        onSettled: () => queryClient.invalidateQueries({ queryKey: metaWhatsAppKeys.all(slug) }),
    })
}

type Revision = { id: string; revisao: number }

export const useCreateMetaConnection = () => useConnectionMutation<ConnectionCreateData, MetaConnectionDto>((path, input) => api.post(path, input))
export const useUpdateMetaConnection = () => useConnectionMutation<ConnectionUpdateData & { id: string }, MetaConnectionDto>((path, { id, ...input }) => api.put(`${path}/${id}`, input))
export const useReconnectMeta = () => useConnectionMutation<Revision & { credencial: string }, MetaConnectionDto>((path, { id, ...input }) => api.post(`${path}/${id}/reconnect`, input))
export const useVerifyMeta = () => useConnectionMutation<string, MetaConnectionDto>((path, id) => api.post(`${path}/${id}/verify`, {}))
export const useTestMeta = () => useConnectionMutation<ConnectionTestInput & { id: string }, MetaTestDto>((path, { id, ...input }) => api.post(`${path}/${id}/test`, input))
export const useMetaMode = () => useConnectionMutation<Revision & { acao: "activate" | "pause" }, MetaConnectionDto>(async (path, { id, revisao, acao }) => {
    if (acao === "pause") return api.post(`${path}/${id}/pause`, { revisao })
    // Só o clique em "Ativar transmissão" pede a prova da confirmação.
    const { confirmacao } = unwrapApi((await api.post<ApiResponse<{ confirmacao: string }>>(`${path}/${id}/activate/confirmation`, { revisao })).data)
    return api.post(`${path}/${id}/activate`, { revisao, confirmacao })
})
