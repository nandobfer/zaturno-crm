import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { deliveryRetrySchema } from "@/features/marketing/google-ads/schemas"
import { retryDelivery } from "@/features/marketing/google-ads/services/delivery-service"

/** POST — avalia ou envia de novo, com a mesma identidade no Google. */
export const POST = withCompanyRoute<{ deliveryId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, deliveryRetrySchema)
        if (!body.ok) return body.response
        return ok(await retryDelivery(ctx, params.deliveryId, body.data))
    },
    { permission: "marketing.manage_sends" },
)
