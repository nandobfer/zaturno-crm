import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { buttonUpdateSchema } from "@/features/marketing/sites/schemas"
import { updateButton } from "@/features/marketing/sites/services/whatsapp-button-service"

/** PATCH /api/{slug}/marketing/sites/{siteId}/whatsapp-buttons/{buttonId} — edita, ativa ou pausa (ZC-97). Devolve o site. */
export const PATCH = withCompanyRoute<{ siteId: string; buttonId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, buttonUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateButton(ctx, params.siteId, params.buttonId, body.data))
    },
    { permission: "marketing.configure" },
)
