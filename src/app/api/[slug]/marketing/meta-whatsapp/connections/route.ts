import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { createConnection, listConnections } from "@/features/marketing/conversions/destinations/meta-whatsapp/connection-service"
import { connectionCreateSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"

/** GET /api/{slug}/marketing/meta-whatsapp/connections — vínculos da Meta Ads — WhatsApp (ZC-100), sem a credencial. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listConnections(ctx)), { anyPermission: ["marketing.view", "marketing.configure"] })

/** POST — cadastra em simulação local. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionCreateSchema)
        if (!body.ok) return body.response
        return ok(await createConnection(ctx, body.data))
    },
    { permission: "marketing.configure" },
)
