import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mappingPauseSchema } from "@/features/marketing/google-ads/schemas"
import { pauseMapping } from "@/features/marketing/google-ads/services/mapping-service"
import { getGoogleAds } from "@/features/marketing/google-ads/services/overview"

/** POST — pausa ou retoma o vínculo. Pausar funciona também sem o plano. */
export const POST = withCompanyRoute<{ mappingId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, mappingPauseSchema)
        if (!body.ok) return body.response
        await pauseMapping(ctx, params.mappingId, body.data)
        return ok(await getGoogleAds(ctx))
    },
    { anyPermission: ["marketing.manage_sends", "marketing.configure"] },
)
