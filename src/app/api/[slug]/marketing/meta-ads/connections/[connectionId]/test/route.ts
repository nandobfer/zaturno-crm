import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { webConnectionTestSchema } from "@/features/marketing/conversions/destinations/meta-web/schemas"
import { testConnection } from "@/features/marketing/conversions/destinations/meta-web/verification-service"

/** POST …/{connectionId}/test — envia um evento de teste, com pessoa fictícia e o código da aba Testar eventos. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, webConnectionTestSchema)
        if (!body.ok) return body.response
        return ok(await testConnection(ctx, params.connectionId, body.data))
    },
    { permission: "marketing.manage_sends" },
)
