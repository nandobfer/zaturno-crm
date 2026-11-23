import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { planChangeSchema } from "@/features/billing/schemas"
import { changeSubscriptionPlan } from "@/features/billing/services/subscription-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/plan/subscription/change — troca entre planos pagos do mesmo ciclo, a partir da próxima cobrança. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, planChangeSchema)
        if (!body.ok) return body.response
        await changeSubscriptionPlan(ctx, body.data, ctx.auth)
        return ok({ agendada: true })
    },
    { permission: "company_plan.manage" },
)
