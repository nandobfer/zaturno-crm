import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { deliveryValidateSchema } from "@/features/marketing/google-ads/schemas"
import { validateDelivery } from "@/features/marketing/google-ads/services/delivery-service"

/** POST — envia o marco ao Google só para conferência (`validateOnly`), no destino que a pessoa confirmou. */
export const POST = withCompanyRoute<{ deliveryId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, deliveryValidateSchema)
        if (!body.ok) return body.response
        return ok(await validateDelivery(ctx, params.deliveryId, body.data))
    },
    { permission: "marketing.manage_sends" },
)
