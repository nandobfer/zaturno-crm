import { paginated, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { deliveryQuerySchema } from "@/features/marketing/google-ads/schemas"
import { listDeliveries } from "@/features/marketing/google-ads/services/delivery-service"

/** GET — envios ao Google dos leads que a pessoa alcança. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const query = deliveryQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams))
        if (!query.success) return validationError(query.error)
        const { items, ...pagination } = await listDeliveries(ctx, query.data)
        return paginated(items, pagination)
    },
    { anyPermission: ["marketing.view", "marketing.manage_sends"] },
)
