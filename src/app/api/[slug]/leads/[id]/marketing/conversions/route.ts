import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { conversionQuerySchema } from "@/features/marketing/conversions/schemas"
import { listLeadConversions } from "@/features/marketing/conversions/services/conversion-query"

/** GET /api/{slug}/leads/{id}/marketing/conversions — conversões do lead, no escopo do funil; valores só com `quotes.view`. */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const query = conversionQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        return ok(await listLeadConversions(ctx, params.id, query.data))
    },
    { permission: "marketing.view" },
)
