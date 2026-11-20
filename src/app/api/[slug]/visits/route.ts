import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { visitQuerySchema } from "@/features/visits/schemas"
import { listVisits } from "@/features/visits/services/visit-service"

export const runtime = "nodejs"

/**
 * GET /api/{slug}/visits — visitas (issue #51): da pessoa ou da equipe (`visao=equipe`, com `visits.team`), por
 * período (`de`/`ate`), `resultado[]`, `status[]`, `vendedor[]`; `clientId` = histórico do cliente na ficha.
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = visitQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["vendedor", "resultado", "status"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listVisits(ctx, parsed.data))
    },
    { permission: "visits.view" },
)
