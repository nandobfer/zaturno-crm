import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { connectionTestSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { testConnection } from "@/features/marketing/conversions/destinations/meta-whatsapp/verification-service"

/** POST …/{connectionId}/test — envia um evento de teste, com clique fictício e o código da aba Testar eventos. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, connectionTestSchema)
        if (!body.ok) return body.response
        return ok(await testConnection(ctx, params.connectionId, body.data))
    },
    { permission: "marketing.manage_sends" },
)
