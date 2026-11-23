import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { portalSchema } from "@/features/billing/schemas"
import { createPortalLink } from "@/features/billing/services/subscription-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/plan/portal — link do portal do cliente ("Gerenciar pagamento"), gerado na hora (ZC-23). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, portalSchema)
        if (!body.ok) return body.response
        return ok(await createPortalLink(ctx, body.data.assinaturaId))
    },
    { permission: "company_plan.manage" },
)
