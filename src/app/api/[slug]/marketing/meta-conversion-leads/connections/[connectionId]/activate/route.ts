import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { assertActivationProof } from "@/features/marketing/conversions/destinations/meta-conversion-leads/activation-proof"
import { connectionActivateSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"
import { activateConnection } from "@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service"

/** POST …/{connectionId}/activate — passa a transmitir os fatos a partir de agora. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionActivateSchema)
        if (!body.ok) return body.response
        const prova = await assertActivationProof(ctx, params.connectionId, body.data.revisao, body.data.confirmacao)
        return ok(await activateConnection(ctx, params.connectionId, body.data.revisao, prova))
    },
    { permission: "marketing.manage_sends" },
)
