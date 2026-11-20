import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { productImportTemplate } from "@/features/products/services/product-import-service"

/** GET /api/{slug}/products/import/template — planilha modelo (uma linha por produto). */
export const GET = withCompanyRoute(async () => spreadsheetResponse(productImportTemplate(), "modelo-produtos.xlsx"), {
    permission: "products.import",
})
