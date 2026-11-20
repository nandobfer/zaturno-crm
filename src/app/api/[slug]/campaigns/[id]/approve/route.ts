import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { approveSchema } from "@/features/campaigns/schemas"
import { runCampaignAction } from "@/features/campaigns/services/campaign-service"

/**
 * POST /api/{slug}/campaigns/{id}/approve — transição validada no servidor (FR-048). Quem criou ou
 * submeteu a campanha também aprova (autoaprovação), com `{ justificativa }` obrigatória.
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, approveSchema)
        if (!body.ok) return body.response
        return ok(await runCampaignAction(ctx, params.id, "approve", { justificativa: body.data.justificativa, versao: body.data.versao }))
    },
    { permission: "campaigns.approve" },
)
