import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { approveSchema } from "@/features/campaigns/schemas"
import { approveChange } from "@/features/campaigns/services/campaign-change-service"

/**
 * POST /api/{slug}/campaigns/{id}/change/approve — aprova a alteração pendente (#293). Quem a enviou também
 * aprova, com `{ justificativa }`. `versao` = `enviadaEm` da alteração revisada.
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, approveSchema)
        if (!body.ok) return body.response
        return ok(await approveChange(ctx, params.id, body.data))
    },
    { permission: "campaigns.approve" },
)
