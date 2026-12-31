import { paginated, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { pendingQuerySchema } from "@/features/marketing/sites/schemas"
import { listPending } from "@/features/marketing/sites/services/pending-service"

/** GET /api/{slug}/marketing/submissions — recebimentos com pendência, sem os dados enviados (ZC-94). */
export const GET = withCompanyRoute(async ({ req, ctx }) => {
    const query = pendingQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams))
    if (!query.success) return validationError(query.error)
    const { items, ...pagination } = await listPending(ctx, query.data)
    return paginated(items, pagination)
}, { anyPermission: ["marketing.view", "marketing.configure"] })
