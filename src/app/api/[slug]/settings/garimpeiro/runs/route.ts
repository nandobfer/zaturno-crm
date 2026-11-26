import { withCompanyRoute } from "@/lib/auth/company-route"
import { paginated } from "@/lib/api/responses"
import { listCompanyRuns } from "@/features/garimpeiro/services/run-service"
import { parseRunsQuery } from "@/features/garimpeiro/utils/runs-query"

/** GET /api/{slug}/settings/garimpeiro/runs — execuções do Agente Garimpeiro na empresa (ZC-50), da mais recente. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const query = parseRunsQuery(req.nextUrl.searchParams)
        const result = await listCompanyRuns(ctx.companyId, query)
        return paginated(result.items, { page: result.page, limit: result.pageSize, total: result.total })
    },
    { permission: "garimpeiro.view" },
)
