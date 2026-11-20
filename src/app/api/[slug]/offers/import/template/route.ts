import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { offerImportTemplate } from "@/features/offers/services/offer-import-service"

/** GET /api/{slug}/offers/import/template — planilha modelo (uma linha por produto e UF da oferta, com as condições da empresa). */
export const GET = withCompanyRoute(async ({ ctx }) => spreadsheetResponse(await offerImportTemplate(ctx.companyId), "modelo-ofertas.xlsx"), {
    permission: "offers.import",
})
