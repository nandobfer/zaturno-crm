"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import type { OfferImportRowData } from "../services/offer-import-service"
import { offerKeys } from "./useOffers"

/** Carga de ofertas por planilha (mesmo fluxo da importação de clientes). */
export function useOfferImport() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useSpreadsheetImportWorkflow<OfferImportRowData>({
        baseUrl: `/${slug}/offers/import`,
        templateFilename: "modelo-ofertas.xlsx",
        entityLabel: "ofertas",
        onImportSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: offerKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["products", slug] })
        },
        // Reimportar substitui a lista de produtos: a linha "sem alteração" volta para continuar na oferta.
        resendRow: (row) => row.status !== "erro",
    })
}
