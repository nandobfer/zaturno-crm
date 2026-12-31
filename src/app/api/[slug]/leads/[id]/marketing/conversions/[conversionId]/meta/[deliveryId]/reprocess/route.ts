import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { reprocessMetaDelivery } from "@/features/marketing/conversions/services/meta-delivery-actions"

/** POST …/meta/{deliveryId}/reprocess — põe na fila de novo um envio bloqueado ou com falha. */
export const POST = withCompanyRoute<{ id: string; conversionId: string; deliveryId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        return ok(await reprocessMetaDelivery(ctx, params.id, params.conversionId, params.deliveryId))
    },
    { permission: "marketing.manage_sends" },
)
