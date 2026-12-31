import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mappingUpdateSchema } from "@/features/marketing/google-ads/schemas"
import { updateMapping } from "@/features/marketing/google-ads/services/mapping-service"
import { getGoogleAds } from "@/features/marketing/google-ads/services/overview"

/** PATCH — muda a origem, a ação ou as conversões otimizadas; o destino novo volta à simulação. */
export const PATCH = withCompanyRoute<{ mappingId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, mappingUpdateSchema)
        if (!body.ok) return body.response
        await updateMapping(ctx, params.mappingId, body.data)
        return ok(await getGoogleAds(ctx))
    },
    { permission: "marketing.configure" },
)
