import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { whatsAppNumberSchema } from "@/features/whatsapp/numbers/schemas"
import { getCompanyNumber, removeCompanyNumber, saveCompanyNumber } from "@/features/whatsapp/numbers/number-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/whatsapp/number — número da empresa (sem segredos) ou `null`. */
export const GET = withCompanyRoute(async ({ ctx }) => ok({ number: await getCompanyNumber(ctx) }), { permission: "settings.whatsapp.view" })

/** PUT /api/{slug}/settings/whatsapp/number — cadastra ou troca; valida tudo na Meta antes de gravar (422 com o motivo). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, whatsAppNumberSchema)
        if (!body.ok) return body.response
        return ok({ number: await saveCompanyNumber(ctx, body.data) })
    },
    { permission: "settings.whatsapp.edit" },
)

/** DELETE /api/{slug}/settings/whatsapp/number — remove (envios voltam a "não configurado"). */
export const DELETE = withCompanyRoute(
    async ({ ctx }) => {
        await removeCompanyNumber(ctx)
        return ok({ number: null })
    },
    { permission: "settings.whatsapp.edit" },
)
