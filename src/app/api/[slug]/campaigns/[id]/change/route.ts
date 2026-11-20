import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { AuthorizationError } from "@/lib/auth/errors"
import { campaignChangeSchema } from "@/features/campaigns/schemas"
import { closeChange, submitChange } from "@/features/campaigns/services/campaign-change-service"

type Params = { id: string }

/**
 * POST /api/{slug}/campaigns/{id}/change — envia a alteração de uma campanha em andamento para aprovação
 * (#293): só os campos liberados; a campanha segue com a versão aprovada. Pede editar e submeter.
 */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        if (!ctx.can("campaigns.edit")) throw new AuthorizationError(403)
        const body = await parseBody(req, campaignChangeSchema)
        if (!body.ok) return body.response
        return ok(await submitChange(ctx, params.id, body.data))
    },
    { permission: "campaigns.submit" },
)

/** DELETE — retira a alteração (só quem a enviou); a campanha não muda. */
export const DELETE = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await closeChange(ctx, params.id, "withdraw")), { permission: "campaigns.submit" })
