import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { audiencePreviewSchema } from "@/features/campaigns/schemas"
import { listAudienceClients } from "@/features/campaigns/services/audience-service"
import { withValidClientFields } from "@/features/campaigns/services/segment-client-fields"

/**
 * POST /api/{slug}/campaigns/audience-clients — lista "Clientes do público" (#197): o público do segmento
 * enviado mais os tirados à mão que ainda atendem aos filtros, inteira (a busca é na tela). Quem só vê campanhas
 * também lê a lista (sem tirar nem devolver: isso é editar a campanha).
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, audiencePreviewSchema)
        if (!body.ok) return body.response
        const { campanha, ...segment } = body.data
        return ok(await listAudienceClients(ctx, await withValidClientFields(ctx.companyId, segment), campanha))
    },
    { anyPermission: ["campaigns.edit", "campaigns.view"] },
)
