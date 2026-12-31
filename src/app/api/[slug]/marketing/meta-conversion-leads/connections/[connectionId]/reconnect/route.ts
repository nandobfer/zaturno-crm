import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { connectionReconnectSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"
import { reconnectConnection } from "@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service"

/** POST …/{connectionId}/reconnect — troca a credencial publicitária. Invalida a verificação e nunca religa a transmissão. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionReconnectSchema)
        if (!body.ok) return body.response
        return ok(await reconnectConnection(ctx, params.connectionId, body.data))
    },
    { permission: "marketing.configure" },
)
