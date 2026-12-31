import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { buttonCreateSchema } from "@/features/marketing/sites/schemas"
import { createButton } from "@/features/marketing/sites/services/whatsapp-button-service"

/** POST /api/{slug}/marketing/sites/{siteId}/whatsapp-buttons — cadastra o botão de WhatsApp, pausado (ZC-97). Devolve o site. */
export const POST = withCompanyRoute<{ siteId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, buttonCreateSchema)
        if (!body.ok) return body.response
        return created(await createButton(ctx, params.siteId, body.data))
    },
    { permission: "marketing.configure" },
)
