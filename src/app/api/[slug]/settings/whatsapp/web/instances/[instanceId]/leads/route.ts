import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { instanceLeadsSchema } from "@/features/whatsapp/evolution/schemas"
import { saveInstanceLeads } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** PUT /api/{slug}/settings/whatsapp/web/instances/{instanceId}/leads — mensagens recebidas criam e avançam leads. */
export const PUT = withCompanyRoute<{ instanceId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, instanceLeadsSchema)
        if (!body.ok) return body.response
        return ok({ instance: await saveInstanceLeads(ctx, params.instanceId, body.data.criaLeads) })
    },
    { permission: "settings.whatsapp.edit" },
)
