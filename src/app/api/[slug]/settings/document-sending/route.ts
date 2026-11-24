import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { documentSendingSchema } from "@/features/sales-settings/schemas"
import { getDocumentSending, updateDocumentSending } from "@/features/sales-settings/services/document-sending-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/document-sending — número de envio e regra das propostas e cotações pelo WhatsApp. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getDocumentSending(ctx)), { permission: "settings.sales.view" })

/** PUT /api/{slug}/settings/document-sending — altera o número de envio e a regra (auditado; tempo real). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, documentSendingSchema)
        if (!body.ok) return body.response
        return ok(await updateDocumentSending(ctx, body.data))
    },
    { permission: "settings.sales.preferences.edit" },
)
