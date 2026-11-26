import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { instanceReadReceiptSchema } from "@/features/whatsapp/evolution/schemas"
import { saveInstanceReadReceipt } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** PUT /api/{slug}/settings/whatsapp/web/instances/{instanceId}/read-receipt — confirmação de leitura e "Digitando". */
export const PUT = withCompanyRoute<{ instanceId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, instanceReadReceiptSchema)
        if (!body.ok) return body.response
        return ok({ instance: await saveInstanceReadReceipt(ctx, params.instanceId, body.data) })
    },
    { permission: "settings.whatsapp.edit" },
)
