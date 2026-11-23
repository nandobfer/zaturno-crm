import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { automationsSchema } from "@/features/funnel/board-schemas"
import { updateFunnelAutomations } from "@/features/funnel/services/funnel-board-service"

export const runtime = "nodejs"

/** PUT /api/{slug}/funnel/automations — colunas das automações (entrada, resposta do cliente e primeira cotação). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, automationsSchema)
        if (!body.ok) return body.response
        return ok(await updateFunnelAutomations(ctx, body.data))
    },
    { permission: "funnel.columns.edit" },
)
