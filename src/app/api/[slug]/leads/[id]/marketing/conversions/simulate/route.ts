import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { conversionSimulateSchema } from "@/features/marketing/conversions/schemas"
import { simulateLeadConversion } from "@/features/marketing/conversions/services/conversion-preview"

/** POST /api/{slug}/leads/{id}/marketing/conversions/simulate — avalia agora, sem gravar nem enviar nada. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, conversionSimulateSchema)
        if (!body.ok) return body.response
        return ok(await simulateLeadConversion(ctx, params.id, body.data.eventoId))
    },
    { permission: "marketing.view" },
)
