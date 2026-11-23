import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { createColumnSchema } from "@/features/funnel/board-schemas"
import { createFunnelColumn } from "@/features/funnel/services/funnel-board-service"

export const runtime = "nodejs"

/** POST /api/{slug}/funnel/columns — cria uma coluna de andamento logo depois de `afterKey` (ou no fim). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, createColumnSchema)
        if (!body.ok) return body.response
        return created(await createFunnelColumn(ctx, body.data))
    },
    { permission: "funnel.columns.edit" },
)
