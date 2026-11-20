import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { returnSchema } from "@/features/campaigns/schemas"
import { runCampaignAction } from "@/features/campaigns/services/campaign-service"

/** POST /api/{slug}/campaigns/{id}/return — devolve para Rascunho com observação (≥ 5 caracteres). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, returnSchema)
        if (!body.ok) return body.response
        return ok(await runCampaignAction(ctx, params.id, "return", { observacao: body.data.observacao }))
    },
    { permission: "campaigns.approve" },
)
