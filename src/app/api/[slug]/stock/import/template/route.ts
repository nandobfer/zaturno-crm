import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { stockImportTemplate } from "@/features/stock/services/stock-import-service"

/** GET /api/{slug}/stock/import/template — planilha modelo (uma linha por produto e filial). */
export const GET = withCompanyRoute(async () => spreadsheetResponse(stockImportTemplate(), "modelo-estoque.xlsx"), { permission: "stock.import" })
