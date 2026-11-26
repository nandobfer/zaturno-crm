import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { connectInstanceSchema } from "@/features/whatsapp/evolution/schemas"
import { connectInstance } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/settings/whatsapp/web/instances/{instanceId}/connect — QR code (`{ mode: "qr" }`) ou código de pareamento. */
export const POST = withCompanyRoute<{ instanceId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, connectInstanceSchema)
        if (!body.ok) return body.response
        return ok({ instance: await connectInstance(ctx, params.instanceId, body.data, new URL(req.url).origin) })
    },
    { permission: "settings.whatsapp.edit" },
)
