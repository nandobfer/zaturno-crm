import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { connectionTestSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"
import { testConnection } from "@/features/marketing/conversions/destinations/meta-conversion-leads/verification-service"

/** POST …/{connectionId}/test — envia um evento de teste, com lead de teste confirmado e o código da aba Testar eventos. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionTestSchema)
        if (!body.ok) return body.response
        return ok(await testConnection(ctx, params.connectionId, body.data))
    },
    { permission: "marketing.manage_sends" },
)
