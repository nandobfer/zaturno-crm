import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mappingCreateSchema } from "@/features/marketing/google-ads/schemas"
import { createMapping } from "@/features/marketing/google-ads/services/mapping-service"
import { getGoogleAds } from "@/features/marketing/google-ads/services/overview"

/** POST — liga um evento comercial a uma ação do Google Ads, em simulação local. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, mappingCreateSchema)
        if (!body.ok) return body.response
        await createMapping(ctx, body.data)
        return created(await getGoogleAds(ctx))
    },
    { permission: "marketing.configure" },
)
