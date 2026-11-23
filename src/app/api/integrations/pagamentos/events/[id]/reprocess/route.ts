import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { reprocessBillingEvent } from "@/features/billing/services/webhook-intake"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/integrations/pagamentos/events/{id}/reprocess — reprocessa um evento com falha a partir do corpo guardado. */
export const POST = withAuthRoute<{ id: string }>(async ({ auth, params }) => ok(await reprocessBillingEvent(params.id, auth)), {
    permission: "integrations.pagamentos.edit",
})
