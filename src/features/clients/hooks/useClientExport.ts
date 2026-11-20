"use client"

import axios from "axios"
import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { downloadSpreadsheet } from "@/features/spreadsheet-import/utils/spreadsheet"
import type { ClientExportBody } from "../schemas"

/** A resposta de erro chega como ArrayBuffer (`responseType`): lê o JSON para mostrar a mensagem do servidor. */
function exportErrorMessage(error: unknown): string {
    const fallback = "Não foi possível exportar os clientes. Tente novamente."
    if (axios.isAxiosError(error) && error.response?.data instanceof ArrayBuffer) {
        try {
            const body = JSON.parse(new TextDecoder().decode(error.response.data)) as { error?: string }
            return body.error ?? fallback
        } catch {
            return fallback
        }
    }
    return apiErrorMessage(error, fallback)
}

/** Exportar a lista de clientes (GO-DEV-873): baixa a planilha completa ou a lista para campanha. */
export function useClientExport() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (input: ClientExportBody) => {
            const response = await api.post<ArrayBuffer>(`/${slug}/clients/export`, input, { responseType: "arraybuffer" })
            const disposition = String(response.headers["content-disposition"] ?? "")
            const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? "clientes.xlsx"
            downloadSpreadsheet(response.data, filename)
        },
        onSuccess: (_data, input) => toast.success(input.formato === "campanha" ? "Lista para campanha gerada." : "Planilha de clientes gerada."),
        onError: (error) => toast.error(exportErrorMessage(error)),
    })
}
