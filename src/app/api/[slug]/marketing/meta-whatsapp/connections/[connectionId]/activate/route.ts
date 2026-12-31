import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { connectionRevisionSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { activateConnection } from "@/features/marketing/conversions/destinations/meta-whatsapp/connection-service"

/** POST …/{connectionId}/activate — passa a transmitir os fatos a partir de agora. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, connectionRevisionSchema)
        if (!body.ok) return body.response
        return ok(await activateConnection(ctx, params.connectionId, body.data.revisao))
    },
    { permission: "marketing.manage_sends" },
)
