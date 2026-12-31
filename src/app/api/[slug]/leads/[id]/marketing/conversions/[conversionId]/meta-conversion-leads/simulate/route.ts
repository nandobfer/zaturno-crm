import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { metaSimulateSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"
import { simulateMetaDelivery } from "@/features/marketing/conversions/destinations/meta-conversion-leads/diagnostics-service"

/** POST …/conversions/{conversionId}/meta-conversion-leads/simulate — avalia para um vínculo, sem gravar nem chamar a Meta. */
export const POST = withCompanyRoute<{ id: string; conversionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, metaSimulateSchema)
        if (!body.ok) return body.response
        return ok(await simulateMetaDelivery(ctx, params.id, params.conversionId, body.data.conexaoId))
    },
    { permission: "marketing.view" },
)
