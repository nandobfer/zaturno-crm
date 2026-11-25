import { ok, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { costsQuerySchema } from "@/features/whatsapp/costs/schemas"
import { getWhatsAppCosts } from "@/features/whatsapp/costs/cost-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/settings/whatsapp/costs?from&to&numero — custo estimado do WhatsApp da empresa no período (por origem
 * e por categoria) e o estado dos limites mensais (ZC-45). Número vazio = todos; número de outra empresa → 404.
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const query = costsQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        return ok(await getWhatsAppCosts(ctx, query.data))
    },
    { permission: "settings.whatsapp.costs.view" },
)
