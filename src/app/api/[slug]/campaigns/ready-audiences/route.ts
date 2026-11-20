import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { readyAudiencesSchema } from "@/features/audience-presets/schemas"
import { readyAudiences } from "@/features/audience-presets/services/audience-preset-service"

/**
 * POST /api/{slug}/campaigns/ready-audiences — públicos prontos ativos e disponíveis para a campanha, com
 * os filtros do dia e a quantidade de clientes de cada um nas filiais e na lista da campanha (#197).
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, readyAudiencesSchema)
        if (!body.ok) return body.response
        return ok(await readyAudiences(ctx, body.data))
    },
    { permission: "campaigns.edit" },
)
