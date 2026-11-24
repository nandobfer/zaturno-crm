import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { whatsAppNumberSchema } from "@/features/whatsapp/numbers/schemas"
import { createCompanyNumber, listCompanyNumbers } from "@/features/whatsapp/numbers/number-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/whatsapp/numbers — números da empresa (ativos primeiro, sem segredos). */
export const GET = withCompanyRoute(async ({ ctx }) => ok({ numbers: await listCompanyNumbers(ctx) }), { permission: "settings.whatsapp.view" })

/** POST /api/{slug}/settings/whatsapp/numbers — cadastra um número; valida tudo na Meta antes de gravar (422 com o motivo). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, whatsAppNumberSchema)
        if (!body.ok) return body.response
        return ok({ number: await createCompanyNumber(ctx, body.data) }, { status: 201 })
    },
    { permission: "settings.whatsapp.edit" },
)
