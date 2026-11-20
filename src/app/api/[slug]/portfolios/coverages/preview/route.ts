import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { coveragePreviewSchema } from "@/features/portfolios/schemas"
import { previewCoverage } from "@/features/portfolios/services/coverage-service"

/** POST /api/{slug}/portfolios/coverages/preview — quantos clientes a cobertura leva e quantos ficam fora (issue #88). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, coveragePreviewSchema)
        if (!body.ok) return body.response
        return ok(await previewCoverage(ctx, body.data.titularId, body.data.provisorioId))
    },
    { permission: "portfolios.coverage" },
)
