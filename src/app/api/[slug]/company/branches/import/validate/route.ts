import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validateBranchImport } from "@/features/companies/services/branch-import"

/** POST /api/{slug}/company/branches/import/validate — prévia: cada linha nova, atualização ou erro. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validateBranchImport(String(ctx.companyId), body.data.rows))
    },
    { permission: "company.branches.import" },
)
