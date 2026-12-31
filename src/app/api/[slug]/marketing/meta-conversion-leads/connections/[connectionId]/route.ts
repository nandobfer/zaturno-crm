import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { getConnection, updateConnection } from "@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service"
import { connectionUpdateSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"

/** GET /api/{slug}/marketing/meta-conversion-leads/connections/{connectionId} */
export const GET = withCompanyRoute<{ connectionId: string }>(async ({ ctx, params }) => ok(await getConnection(ctx, params.connectionId)), { anyPermission: ["marketing.view", "marketing.configure", "marketing.manage_sends"] })

/** PATCH — sobre a revisão lida (409 se outra pessoa alterou). Trocar um ativo pausa e exige verificar de novo. */
export const PATCH = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateConnection(ctx, params.connectionId, body.data))
    },
    { permission: "marketing.configure" },
)
