import { ok, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { costsQuerySchema } from "@/features/whatsapp/costs/schemas"
import { getWhatsAppRealCost } from "@/features/whatsapp/costs/cost-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/settings/whatsapp/costs/real?from&to&numero — "Custo real na Meta" no período (ZC-45). Rota própria:
 * falha da Meta (502 `COST_REPORT_UNAVAILABLE`) não derruba o custo estimado.
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const query = costsQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        return ok(await getWhatsAppRealCost(ctx, query.data))
    },
    { permission: "settings.whatsapp.costs.view" },
)
