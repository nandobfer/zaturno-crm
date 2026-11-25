import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { spendLimitInputSchema } from "@/features/whatsapp/costs/schemas"
import { saveSpendLimit } from "@/features/whatsapp/costs/limits-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * PUT /api/{slug}/settings/whatsapp/costs/limits — define o limite mensal de gasto da empresa ou de um número e o que
 * acontece ao atingir (ZC-45). Número de outra empresa → 404. Auditado; reavalia o alerta de custo.
 */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, spendLimitInputSchema)
        if (!body.ok) return body.response
        return ok(await saveSpendLimit(ctx, body.data))
    },
    { permission: "settings.whatsapp.costs.edit" },
)
