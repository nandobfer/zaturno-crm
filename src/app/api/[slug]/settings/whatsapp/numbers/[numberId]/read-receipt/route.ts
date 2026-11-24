import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { readReceiptSchema } from "@/features/whatsapp/numbers/schemas"
import { saveReadReceiptSettings } from "@/features/whatsapp/numbers/number-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** PUT /api/{slug}/settings/whatsapp/numbers/{numberId}/read-receipt — confirmação de leitura e "digitando" do número. */
export const PUT = withCompanyRoute<{ numberId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, readReceiptSchema)
        if (!body.ok) return body.response
        return ok({ number: await saveReadReceiptSettings(ctx, params.numberId, body.data) })
    },
    { permission: "settings.whatsapp.edit" },
)
