import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { endCoverage } from "@/features/portfolios/services/coverage-service"

/** POST /api/{slug}/portfolios/coverages/{id}/end — "Encerrar cobertura" (ou cancelar a agendada), issue #88. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await endCoverage(ctx, params.id)
        return ok({ id: params.id })
    },
    { permission: "portfolios.coverage" },
)
