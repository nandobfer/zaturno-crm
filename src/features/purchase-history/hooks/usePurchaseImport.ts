"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import type { PurchaseImportRowData } from "../services/purchase-import-service"

/** Histórico de compras por planilha (mesmo fluxo das importações do CRM, issue #125). */
export function usePurchaseImport() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useSpreadsheetImportWorkflow<PurchaseImportRowData>({
        baseUrl: `/${slug}/purchase-history/import`,
        templateFilename: "modelo-historico-compras.xlsx",
        entityLabel: "linhas de histórico de compras",
        onImportSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["settings", slug, "data-sources"] })
            void queryClient.invalidateQueries({ queryKey: ["campaigns", slug] })
        },
    })
}
