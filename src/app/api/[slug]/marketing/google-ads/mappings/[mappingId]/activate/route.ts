import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mappingActivateSchema } from "@/features/marketing/google-ads/schemas"
import { activateMapping } from "@/features/marketing/google-ads/services/mapping-service"
import { getGoogleAds } from "@/features/marketing/google-ads/services/overview"

/** POST — ativa o envio real da configuração já validada (exige todas as filiais e carteiras). */
export const POST = withCompanyRoute<{ mappingId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, mappingActivateSchema)
        if (!body.ok) return body.response
        await activateMapping(ctx, params.mappingId, body.data)
        return ok(await getGoogleAds(ctx))
    },
    { permission: "marketing.manage_sends" },
)
