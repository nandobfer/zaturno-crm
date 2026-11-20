import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { priceImportTemplate } from "@/features/products/services/price-import-service"

export const runtime = "nodejs"

/** GET /api/{slug}/products/price-imports/template — modelo com uma coluna por condição de pagamento ativa e uma aba por UF. */
export const GET = withCompanyRoute(async ({ ctx }) => spreadsheetResponse(await priceImportTemplate(ctx.companyId), "modelo-tabela-de-precos.xlsx"), {
    permission: "products.prices.import",
})
