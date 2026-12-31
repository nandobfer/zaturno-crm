import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { uncertainResolveSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { resolveMetaDelivery } from "@/features/marketing/conversions/services/meta-delivery-actions"

/** POST …/meta/{deliveryId}/resolve — resultado incerto conferido na Meta por uma pessoa. */
export const POST = withCompanyRoute<{ id: string; conversionId: string; deliveryId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, uncertainResolveSchema)
        if (!body.ok) return body.response
        return ok(await resolveMetaDelivery(ctx, params.id, params.conversionId, params.deliveryId, body.data))
    },
    { permission: "marketing.manage_sends" },
)
