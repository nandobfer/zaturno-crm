import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { seatsCheckoutSchema } from "@/features/billing/schemas"
import { startSeatsCheckout } from "@/features/billing/services/checkout-service"
import { publicBaseOf } from "@/features/billing/server/request-origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/plan/seats — checkout de um bloco de vagas adicionais (N ≥ 1), cobrado na hora (ZC-23). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, seatsCheckoutSchema)
        if (!body.ok) return body.response
        return created(await startSeatsCheckout(ctx, body.data, ctx.auth, publicBaseOf(req)))
    },
    { permission: "company_plan.manage" },
)
