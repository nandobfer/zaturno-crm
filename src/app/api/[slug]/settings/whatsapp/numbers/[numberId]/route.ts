import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { whatsAppNumberSchema } from "@/features/whatsapp/numbers/schemas"
import { getCompanyNumber, removeCompanyNumber, updateCompanyNumber } from "@/features/whatsapp/numbers/number-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Params = { numberId: string }

/** GET /api/{slug}/settings/whatsapp/numbers/{numberId} — um número da empresa (sem segredos); de outra empresa = 404. */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok({ number: await getCompanyNumber(ctx, params.numberId) }), { permission: "settings.whatsapp.view" })

/** PUT /api/{slug}/settings/whatsapp/numbers/{numberId} — altera credenciais, PIN e rótulo (WABA e Phone ID travados). */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, whatsAppNumberSchema)
        if (!body.ok) return body.response
        return ok({ number: await updateCompanyNumber(ctx, params.numberId, body.data) })
    },
    { permission: "settings.whatsapp.edit" },
)

/** DELETE /api/{slug}/settings/whatsapp/numbers/{numberId} — remove (campanhas pendentes dele falham). */
export const DELETE = withCompanyRoute<Params>(
    async ({ ctx, params }) => {
        await removeCompanyNumber(ctx, params.numberId)
        return ok({ number: null })
    },
    { permission: "settings.whatsapp.edit" },
)
