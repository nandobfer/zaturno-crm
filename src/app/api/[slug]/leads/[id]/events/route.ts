import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listLeadEvents } from "@/features/funnel/services/lead-query"

/** GET /api/{slug}/leads/{id}/events — histórico de etapa, responsável, interesse e cotação. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await listLeadEvents(ctx, params.id)), {
    permission: "funnel.view",
})
