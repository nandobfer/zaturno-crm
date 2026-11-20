import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { returnSchema } from "@/features/campaigns/schemas"
import { closeChange } from "@/features/campaigns/services/campaign-change-service"

/** POST /api/{slug}/campaigns/{id}/change/return — devolve a alteração com observação (≥ 5); a campanha não muda (#293). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, returnSchema)
        if (!body.ok) return body.response
        return ok(await closeChange(ctx, params.id, "return", body.data.observacao))
    },
    { permission: "campaigns.approve" },
)
