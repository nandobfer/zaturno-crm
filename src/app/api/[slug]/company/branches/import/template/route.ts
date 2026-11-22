import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { branchImportTemplate } from "@/features/companies/services/branch-import"

/** GET /api/{slug}/company/branches/import/template — planilha modelo. */
export const GET = withCompanyRoute(async () => spreadsheetResponse(branchImportTemplate(), "modelo-filiais.xlsx"), { permission: "company.branches.import" })
