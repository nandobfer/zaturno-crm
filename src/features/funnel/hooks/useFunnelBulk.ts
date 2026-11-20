"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { downloadSpreadsheet } from "@/features/spreadsheet-import/utils/spreadsheet"
import type { BulkLeadActionBody, LeadExportBody, LeadSelectionBody } from "../schemas"
import type { BulkPreviewDto, BulkResultDto } from "../types"
import { funnelKeys } from "./useFunnel"

/** Ações em lote, prévia da seleção e exportação da visão Lista (GO-DEV-754). */

export function useBulkPreview() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (selecao: LeadSelectionBody) => unwrapApi((await api.post<ApiResponse<BulkPreviewDto>>(`/${slug}/leads/bulk/preview`, { selecao })).data),
    })
}

export function useBulkLeadAction() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: BulkLeadActionBody) => unwrapApi((await api.post<ApiResponse<BulkResultDto>>(`/${slug}/leads/bulk`, input)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível aplicar a ação em lote. Tente novamente.")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) }),
    })
}

export function useExportLeads() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (input: LeadExportBody) => {
            const response = await api.post<ArrayBuffer>(`/${slug}/leads/export`, input, { responseType: "arraybuffer" })
            const disposition = String(response.headers["content-disposition"] ?? "")
            const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? "funil.xlsx"
            downloadSpreadsheet(response.data, filename)
        },
        onSuccess: () => toast.success("Planilha gerada."),
        onError: () => toast.error("Não foi possível exportar os leads. Tente novamente."),
    })
}
