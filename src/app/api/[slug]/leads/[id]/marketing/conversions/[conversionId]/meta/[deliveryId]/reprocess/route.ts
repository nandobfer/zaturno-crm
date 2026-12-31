import { retryMetaSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { ok,validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { reprocessMetaDelivery } from "@/features/marketing/conversions/services/meta-delivery-actions"

/** POST …/meta/{deliveryId}/reprocess — põe na fila de novo um envio bloqueado ou com falha. */
export const POST = withCompanyRoute<{ id: string; conversionId: string; deliveryId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const seen=retryMetaSchema.safeParse(await req.json().catch(()=>null))
        if(!seen.success)return validationError(seen.error)
        return ok(await reprocessMetaDelivery(ctx, params.id, params.conversionId, params.deliveryId,new Date(),seen.data))
    },
    { permission: "marketing.manage_sends" },
)
