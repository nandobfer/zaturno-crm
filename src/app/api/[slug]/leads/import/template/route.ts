import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { leadImportTemplate } from "@/features/funnel/services/lead-import-service"

/** GET /api/{slug}/leads/import/template — planilha modelo. */
export const GET = withCompanyRoute(async () => spreadsheetResponse(leadImportTemplate(), "modelo-leads.xlsx"), {
    permission: "funnel.import",
})
