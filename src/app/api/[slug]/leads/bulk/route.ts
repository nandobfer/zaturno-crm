import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { bulkLeadActionSchema } from "@/features/funnel/schemas"
import { runBulkLeadAction } from "@/features/funnel/services/lead-bulk-service"

/** Lotes grandes (até 10 mil leads) gravam lead a lead, com histórico e auditoria. */
export const maxDuration = 300

/**
 * POST /api/{slug}/leads/bulk — ação em lote da visão Lista: atribuir (`funnel.assign_bulk`),
 * mover de etapa (`funnel.move_bulk`) ou marcar como perdido (`funnel.mark_lost_bulk`). Cada lead
 * só muda se a pessoa pudesse alterá-lo sozinha; os demais voltam no resumo com o motivo.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, bulkLeadActionSchema)
        if (!body.ok) return body.response
        return ok(await runBulkLeadAction(ctx, body.data))
    },
    { anyPermission: ["funnel.assign_bulk", "funnel.move_bulk", "funnel.mark_lost_bulk"] },
)
