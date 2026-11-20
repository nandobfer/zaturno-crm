import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { clientImportTemplate } from "@/features/clients/services/client-import-service"

/** GET /api/{slug}/clients/import/template — planilha modelo. */
export const GET = withCompanyRoute(async ({ ctx }) => spreadsheetResponse(await clientImportTemplate(ctx.companyId), "modelo-clientes.xlsx"), {
    permission: "clients.import",
})
