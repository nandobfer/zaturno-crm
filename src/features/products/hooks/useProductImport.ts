"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import type { ProductImportRowData } from "../services/product-import-service"
import { productKeys } from "./useProducts"

/** Carga de produtos por planilha (mesmo fluxo da importação de clientes). */
export function useProductImport() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useSpreadsheetImportWorkflow<ProductImportRowData>({
        baseUrl: `/${slug}/products/import`,
        templateFilename: "modelo-produtos.xlsx",
        entityLabel: "produtos",
        onImportSuccess: () => void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) }),
    })
}
