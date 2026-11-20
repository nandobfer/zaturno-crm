import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validateClientImport } from "@/features/clients/services/client-import-service"

/** POST /api/{slug}/clients/import/validate — prévia: cada linha nova, atualização ou erro. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validateClientImport(ctx, body.data.rows))
    },
    { permission: "clients.import" },
)
