"use client"
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { marketingKeys } from "./useMarketing"
import type { Overview, Options, ConnectionDto } from "../conversions/destinations/meta-conversion-leads/types"
import type { getDiagnostics } from "../conversions/destinations/meta-conversion-leads/diagnostics-service"

const base = (slug: string) => `/${slug}/marketing/meta-conversion-leads/connections`
function useRead<T>(path: string, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...marketingKeys.all(slug), "conversion-leads", path],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<T>>(base(slug) + path)).data),
        enabled: !!slug && enabled,
    })
}
export const useStageConnections = () => useRead<Overview>("")
export const useStageOptions = () => useRead<Options>("/options")
export const useStageDiagnostics = (id: string) => useRead<Awaited<ReturnType<typeof getDiagnostics>>>(`/${id}/diagnostics`)
const failed = (error: unknown) => {
    toast.error(apiErrorMessage(error, "Não foi possível concluir a ação."))
}
export function useStageMutation() {
    const slug = useCompanySlug(),
        client = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, action, body }: { id?: string; action: "create" | "edit" | "verify" | "reconnect" | "test" | "activate" | "pause"; body: object }) => {
            const path = base(slug) + (id ? `/${id}` : "")
            const proof = action === "activate" ? unwrapApi((await api.post<ApiResponse<{ confirmacao: string }>>(`${path}/activate/confirmation`, body)).data) : {}
            return unwrapApi(
                (
                    await api.request<ApiResponse<ConnectionDto>>({
                        url: action === "edit" || action === "create" ? path : `${path}/${action}`,
                        method: action === "edit" ? "PATCH" : "POST",
                        data: { ...body, ...proof },
                    })
                ).data,
            )
        },
        onError: failed,
        onSuccess: (doc, { action }) => {
            toast(
                action === "test"
                    ? `Teste: ${doc.resultado}`
                    : action === "verify"
                      ? doc.verificada
                          ? "Acesso confirmado"
                          : "Confira as pendências da conexão"
                      : "Conexão atualizada",
            )
        },
        onSettled: () => client.invalidateQueries({ queryKey: marketingKeys.all(slug) }),
    })
}
export function useStageSimulation(lead: string, id: string) {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (conexaoId: string) =>
            unwrapApi((await api.post<ApiResponse<string>>(`/${slug}/leads/${lead}/marketing/conversions/${id}/meta-conversion-leads/simulate`, { conexaoId })).data),
        onError: failed,
        onSuccess: (message) => {
            toast(message)
        },
    })
}
