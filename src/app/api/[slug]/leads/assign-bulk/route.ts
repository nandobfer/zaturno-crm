import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assignBulkSchema } from "@/features/funnel/schemas"
import { assignBulk } from "@/features/funnel/services/lead-service"

/** POST /api/{slug}/leads/assign-bulk — atribuição em lote (barra fixa de seleção). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, assignBulkSchema)
        if (!body.ok) return body.response
        return ok(await assignBulk(ctx, body.data.leadIds, body.data.responsavelId))
    },
    { permission: "funnel.assign_bulk" },
)
