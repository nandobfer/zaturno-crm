import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { salesAgentSectionSchema } from "@/features/sales-agent/schemas"
import { assertCanConfigure, getSalesAgentSettings, saveSalesAgentSections } from "@/features/sales-agent/services/settings-service"

/** GET /api/{slug}/settings/sales-agent — configuração do Agente Vendedor da empresa. */
export const GET = withCompanyRoute(async ({ ctx }) => {
    await assertCanConfigure(ctx)
    return ok(await getSalesAgentSettings(ctx))
}, { permission: "sales_agent.configure" })

/** PATCH /api/{slug}/settings/sales-agent — grava as seções enviadas (auditado com antes/depois). */
export const PATCH = withCompanyRoute(async ({ req, ctx }) => {
    const body = await parseBody(req, salesAgentSectionSchema)
    if (!body.ok) return body.response
    return ok(await saveSalesAgentSections(ctx, body.data))
}, { permission: "sales_agent.configure" })
