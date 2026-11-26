import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { disqualifyLead, disqualifySchema } from "@/features/garimpeiro/services/disqualify-service"

/**
 * POST /api/{slug}/leads/{id}/disqualify — desqualifica um lead trazido pelo Agente Garimpeiro (ZC-50) com um motivo
 * existente (`motivoId`) ou novo (`texto`) e aplica a ação configurada na empresa. A permissão final depende da ação
 * (Perdido: `funnel.mark_lost`; Mover/Manter: `funnel.move`), conferida no serviço.
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, disqualifySchema)
        if (!body.ok) return body.response
        return ok(await disqualifyLead(ctx, params.id, body.data))
    },
    { anyPermission: ["funnel.move", "funnel.mark_lost"] },
)
