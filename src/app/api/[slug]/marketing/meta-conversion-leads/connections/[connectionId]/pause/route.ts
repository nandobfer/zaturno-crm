import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { connectionRevisionSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"
import { pauseConnection } from "@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service"

/** POST …/{connectionId}/pause — interrompe novas transmissões e preserva o histórico. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionRevisionSchema)
        if (!body.ok) return body.response
        return ok(await pauseConnection(ctx, params.connectionId, body.data.revisao))
    },
    { permission: "marketing.manage_sends" },
)
