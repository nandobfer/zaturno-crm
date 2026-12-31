import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { metaSimulateSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { simulateMetaDelivery } from "@/features/marketing/conversions/services/meta-delivery-actions"

/** POST …/conversions/{conversionId}/meta/simulate — avalia para um vínculo, sem gravar nem chamar a Meta. */
export const POST = withCompanyRoute<{ id: string; conversionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, metaSimulateSchema)
        if (!body.ok) return body.response
        return ok(await simulateMetaDelivery(ctx, params.id, params.conversionId, body.data.conexaoId))
    },
    { permission: "marketing.view" },
)
