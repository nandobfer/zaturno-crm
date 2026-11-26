import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { phoneReplySchema } from "@/features/whatsapp/evolution/schemas"
import { saveInstancePhoneReply } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** PUT /api/{slug}/settings/whatsapp/web/instances/{instanceId}/phone-reply — o que fazer quando alguém responde pelo celular (R4). */
export const PUT = withCompanyRoute<{ instanceId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, phoneReplySchema)
        if (!body.ok) return body.response
        return ok({ instance: await saveInstancePhoneReply(ctx, params.instanceId, body.data) })
    },
    { permission: "settings.whatsapp.edit" },
)
