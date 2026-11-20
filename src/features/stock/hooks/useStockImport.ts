"use client"

import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import type { StockImportRowData } from "../services/stock-import-service"
import { useInvalidateStock } from "./useStock"

/** Estoque por planilha (mesmo fluxo das importações do CRM). */
export function useStockImport() {
    const slug = useCompanySlug()
    const invalidate = useInvalidateStock()
    return useSpreadsheetImportWorkflow<StockImportRowData>({
        baseUrl: `/${slug}/stock/import`,
        templateFilename: "modelo-estoque.xlsx",
        entityLabel: "saldos de estoque",
        onImportSuccess: () => invalidate(),
    })
}
