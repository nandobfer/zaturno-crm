import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { planCheckoutSchema } from "@/features/billing/schemas"
import { startPlanCheckout } from "@/features/billing/services/checkout-service"
import { publicBaseOf } from "@/features/billing/server/request-origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/{slug}/plan/checkout — checkout hospedado da assinatura de um plano (ZC-23). Devolve `{ url }` para o
 * redirecionamento. 409: `BILLING_DATA_REQUIRED`, `PLAN_PRICE_CHANGED`, `PLAN_CHANGE_REQUIRED`, `PLAN_UNCHANGED`,
 * `PAYMENTS_NOT_CONFIGURED`; 503 com o gateway fora do ar.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, planCheckoutSchema)
        if (!body.ok) return body.response
        return created(await startPlanCheckout(ctx, body.data, ctx.auth, publicBaseOf(req)))
    },
    { permission: "company_plan.manage" },
)
