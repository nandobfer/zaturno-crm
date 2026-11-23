import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getCheckoutReturn } from "@/features/billing/services/checkout-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/plan/checkout/{intencaoId} — estado real do pagamento no retorno do checkout (nunca ativa nada). */
export const GET = withCompanyRoute<{ intencaoId: string }>(async ({ ctx, params }) => ok(await getCheckoutReturn(ctx, params.intencaoId)), {
    permission: "company_plan.view",
})
