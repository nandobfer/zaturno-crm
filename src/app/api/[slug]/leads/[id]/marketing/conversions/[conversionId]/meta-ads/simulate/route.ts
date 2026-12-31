import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { metaSimulateSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { simulateMetaWebDelivery } from "@/features/marketing/conversions/services/meta-delivery-actions"

/** POST …/conversions/{conversionId}/meta-ads/simulate — avalia para um vínculo da Meta Ads (ZC-99), sem gravar nem chamar a Meta. */
export const POST = withCompanyRoute<{ id: string; conversionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, metaSimulateSchema)
        if (!body.ok) return body.response
        return ok(await simulateMetaWebDelivery(ctx, params.id, params.conversionId, body.data.conexaoId))
    },
    { permission: "marketing.view" },
)
