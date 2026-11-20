import { paginated, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { salesAgentSessionsQuerySchema } from "@/features/dashboard/schemas"
import { salesAgentSessionsList } from "@/features/dashboard/services/sales-agent-dashboard"

/** GET /api/{slug}/dashboard/sales-agent/sessions — lista de atendimentos da aba "Agente Vendedor". */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = salesAgentSessionsQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["campanha", "filial"]))
        if (!parsed.success) return validationError(parsed.error)
        const { items, total } = await salesAgentSessionsList(ctx, parsed.data)
        return paginated(items, { page: parsed.data.page, limit: parsed.data.limit, total })
    },
    { permission: "sales_agent.view" },
)
