import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { numberActiveSchema } from "@/features/whatsapp/numbers/schemas"
import { setCompanyNumberActive } from "@/features/whatsapp/numbers/number-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** PUT /api/{slug}/settings/whatsapp/numbers/{numberId}/active — interruptor "Ativo" (desativar falha os pendentes das campanhas dele). */
export const PUT = withCompanyRoute<{ numberId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, numberActiveSchema)
        if (!body.ok) return body.response
        return ok({ number: await setCompanyNumberActive(ctx, params.numberId, body.data) })
    },
    { permission: "settings.whatsapp.select" },
)
