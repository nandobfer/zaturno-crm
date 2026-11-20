import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { salesAgentDashboardQuerySchema } from "@/features/dashboard/schemas"
import { salesAgentDashboard } from "@/features/dashboard/services/sales-agent-dashboard"

/**
 * GET /api/{slug}/dashboard/sales-agent?periodo&de&ate&campanha&filial&motivo&destino&cotacao&segmento&grupo
 * — aba "Agente Vendedor" (`sales_agent.view`, escopo de filial e carteira).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = salesAgentDashboardQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["campanha", "filial"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await salesAgentDashboard(ctx, parsed.data))
    },
    { permission: "sales_agent.view" },
)
