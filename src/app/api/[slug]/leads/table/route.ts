import { paginated, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { leadTableQuerySchema } from "@/features/funnel/schemas"
import { listFunnelTable } from "@/features/funnel/services/lead-table-query"

/**
 * GET /api/{slug}/leads/table — visão Lista do funil (GO-DEV-754): filtros do kanban e da lista,
 * ordenação por coluna e página (25, 50 ou 100), no escopo do perfil.
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = leadTableQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["filial", "campanha", "responsavel", "etapa", "campos", "ncSituacao", "ncMotivo", "ncProduto"]))
        if (!parsed.success) return validationError(parsed.error)
        const result = await listFunnelTable(ctx, parsed.data)
        return paginated(result.items, { page: result.page, limit: result.limit, total: result.total }, result.cotacaoCompraIgnorada ? { cotacaoCompraIgnorada: true } : undefined)
    },
    { permission: "funnel.view" },
)
