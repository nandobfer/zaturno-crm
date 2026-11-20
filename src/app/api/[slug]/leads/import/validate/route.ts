import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validateLeadImport } from "@/features/funnel/services/lead-import-service"

/** POST /api/{slug}/leads/import/validate — prévia: cada linha nova, atualização ou erro. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validateLeadImport(ctx, body.data.rows))
    },
    { permission: "funnel.import" },
)
