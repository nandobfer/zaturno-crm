import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { scheduleSeatsCancel, undoSeatsCancel } from "@/features/billing/services/subscription-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/plan/seats/{id}/cancel — "Cancelar no fim do período" do bloco de vagas (ZC-23). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await scheduleSeatsCancel(ctx, params.id, ctx.auth)
        return ok({ agendado: true })
    },
    { permission: "company_plan.manage" },
)

/** DELETE /api/{slug}/plan/seats/{id}/cancel — "Manter vagas" (até o envio ao gateway). */
export const DELETE = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await undoSeatsCancel(ctx, params.id, ctx.auth)
        return ok({ agendado: false })
    },
    { permission: "company_plan.manage" },
)
