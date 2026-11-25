import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { pricingSaveSchema } from "@/features/whatsapp/costs/schemas"
import { getPricingTable, savePricing } from "@/features/whatsapp/costs/pricing-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/meta/pricing — preços por mensagem da Meta no Brasil, com vigência e histórico (ZC-45). */
export const GET = withAuthRoute(async () => ok(await getPricingTable()), { permission: "integrations.meta.view" })

/** PUT /api/integrations/meta/pricing — grava as linhas alteradas como novas vigências (nunca sobrescreve), auditado. */
export const PUT = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, pricingSaveSchema)
        if (!body.ok) return body.response
        return ok(await savePricing(body.data, auth))
    },
    { permission: "integrations.meta.edit" },
)
