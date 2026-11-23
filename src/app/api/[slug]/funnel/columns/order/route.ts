import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { reorderColumnsSchema } from "@/features/funnel/board-schemas"
import { reorderFunnelColumns } from "@/features/funnel/services/funnel-board-service"

export const runtime = "nodejs"

/** PUT /api/{slug}/funnel/columns/order — nova ordem das colunas do kanban (409 `COLUMNS_CHANGED` se o conjunto mudou). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, reorderColumnsSchema)
        if (!body.ok) return body.response
        return ok(await reorderFunnelColumns(ctx, body.data.ordem))
    },
    { permission: "funnel.columns.edit" },
)
