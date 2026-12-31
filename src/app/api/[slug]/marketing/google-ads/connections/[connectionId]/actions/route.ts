import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { actionLocateSchema } from "@/features/marketing/google-ads/schemas"
import { locateAction } from "@/features/marketing/google-ads/services/connection-service"
import { getGoogleAds } from "@/features/marketing/google-ads/services/overview"

/** POST — localiza uma ação de conversão pelo ID do Google Ads, conferido no Google. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, actionLocateSchema)
        if (!body.ok) return body.response
        const acaoId = await locateAction(ctx, params.connectionId, body.data)
        return ok({ acaoId, situacao: await getGoogleAds(ctx) })
    },
    { permission: "marketing.configure" },
)
