import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { createConnection, listConnections } from "@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service"
import { connectionCreateSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"

/** GET /api/{slug}/marketing/meta-conversion-leads/connections — vínculos da Meta — Formulários (ZC-101), sem a credencial. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listConnections(ctx)), { anyPermission: ["marketing.view", "marketing.configure", "marketing.manage_sends"] })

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
