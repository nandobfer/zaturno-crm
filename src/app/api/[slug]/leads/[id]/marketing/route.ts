import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { journeyQuerySchema } from "@/features/marketing/schemas"
import { getLeadJourney } from "@/features/marketing/services/journey-query"

/** GET /api/{slug}/leads/{id}/marketing — origem e jornada publicitária do lead, no escopo do funil. */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const query = journeyQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        return ok(await getLeadJourney(ctx, params.id, query.data))
    },
    { permission: "marketing.view" },
)
