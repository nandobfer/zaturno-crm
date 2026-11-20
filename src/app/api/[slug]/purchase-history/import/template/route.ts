import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { purchaseImportTemplate } from "@/features/purchase-history/services/purchase-import-service"

/** GET /api/{slug}/purchase-history/import/template — planilha modelo (total mensal por cliente, produto e filial). */
export const GET = withCompanyRoute(async () => spreadsheetResponse(purchaseImportTemplate(), "modelo-historico-compras.xlsx"), { permission: "purchase_history.import" })
