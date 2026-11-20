import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { toggleSchema } from "@/features/sales-agent/schemas"
import { toggleSalesAgent } from "@/features/sales-agent/services/settings-service"

/** POST /api/{slug}/settings/sales-agent/toggle — liga (pré-requisitos) ou desliga (confirmação). */
export const POST = withCompanyRoute(async ({ req, ctx }) => {
    const body = await parseBody(req, toggleSchema)
    if (!body.ok) return body.response
    return ok(await toggleSalesAgent(ctx, body.data))
}, { permission: "sales_agent.configure" })
