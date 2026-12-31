import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { metaReceiptQuerySchema } from "@/features/marketing/meta-lead-ads/schemas"
import { listReceipts } from "@/features/marketing/meta-lead-ads/services/receipt-service"

/** GET — recebimentos, sem dado da pessoa. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const query = metaReceiptQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        return ok(await listReceipts(ctx, query.data))
    },
    { permission: "marketing.view" },
)
