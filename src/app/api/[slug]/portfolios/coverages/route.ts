import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { coverageInputSchema } from "@/features/portfolios/schemas"
import { createCoverage, listCoverages } from "@/features/portfolios/services/coverage-service"

/** GET/POST /api/{slug}/portfolios/coverages — coberturas ativas e agendadas; nova cobertura (issue #88). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listCoverages(ctx)), { permission: "portfolios.view" })

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, coverageInputSchema)
        if (!body.ok) return body.response
        return created(await createCoverage(ctx, body.data))
    },
    { permission: "portfolios.coverage" },
)
