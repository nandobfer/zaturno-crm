import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validateBranchImport } from "@/features/companies/services/branch-import"

/** POST /api/companies/{id}/branches/import/validate — prévia: cada linha nova, atualização ou erro. */
export const POST = withAuthRoute<{ id: string }>(
    async ({ req, params }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validateBranchImport(params.id, body.data.rows))
    },
    { permission: "branches.import" },
)
