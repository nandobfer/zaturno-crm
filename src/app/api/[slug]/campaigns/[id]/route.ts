import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { campaignUpdateSchema } from "@/features/campaigns/schemas"
import { getCampaign, updateCampaign } from "@/features/campaigns/services/campaign-service"

type Params = { id: string }

export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await getCampaign(ctx, params.id)), { permission: "campaigns.view" })

/**
 * PATCH — Rascunho e Agendada (editar agendada volta para Rascunho, nova aprovação) e, só para quem submeteu,
 * Aguardando aprovação (continua em aprovação, #293). Campanha em andamento usa `change` (alteração com aprovação).
 */
export const PATCH = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, campaignUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateCampaign(ctx, params.id, body.data))
    },
    { permission: "campaigns.edit" },
)
