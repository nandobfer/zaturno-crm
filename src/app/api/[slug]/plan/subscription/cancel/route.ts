import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { scheduleSubscriptionCancel, undoSubscriptionCancel } from "@/features/billing/services/subscription-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/plan/subscription/cancel — "Cancelar assinatura": plano e vagas no fim do período pago (ZC-23). */
export const POST = withCompanyRoute(
    async ({ ctx }) => {
        await scheduleSubscriptionCancel(ctx, ctx.auth)
        return ok({ agendado: true })
    },
    { permission: "company_plan.manage" },
)

/** DELETE /api/{slug}/plan/subscription/cancel — "Manter assinatura" (até o envio ao gateway). */
export const DELETE = withCompanyRoute(
    async ({ ctx }) => {
        await undoSubscriptionCancel(ctx, ctx.auth)
        return ok({ agendado: false })
    },
    { permission: "company_plan.manage" },
)
