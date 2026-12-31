import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { connectionRevisionSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { revokeConnection } from "@/features/marketing/conversions/destinations/meta-web/connection-service"

/** POST …/{connectionId}/revoke — apaga a credencial e encerra o vínculo; o histórico permitido fica. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionRevisionSchema)
        if (!body.ok) return body.response
        return ok(await revokeConnection(ctx, params.connectionId, body.data.revisao))
    },
    { permission: "marketing.configure" },
)
