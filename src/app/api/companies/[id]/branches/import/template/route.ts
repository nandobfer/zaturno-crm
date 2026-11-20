import { withAuthRoute } from "@/lib/auth/route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { assertCompany } from "@/features/companies/services/branch-service"
import { branchImportTemplate } from "@/features/companies/services/branch-import"

/** GET /api/companies/{id}/branches/import/template — planilha modelo. */
export const GET = withAuthRoute<{ id: string }>(
    async ({ params }) => {
        await assertCompany(params.id)
        return spreadsheetResponse(branchImportTemplate(), "modelo-filiais.xlsx")
    },
    { permission: "branches.import" },
)
