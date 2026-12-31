import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { buttonTestSchema } from "@/features/marketing/sites/schemas"
import { testButton } from "@/features/marketing/sites/services/whatsapp-button-service"

/** POST /api/{slug}/marketing/sites/{siteId}/whatsapp-buttons/{buttonId}/test — monta o link de exemplo, sem gravar nada (ZC-97). */
export const POST = withCompanyRoute<{ siteId: string; buttonId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, buttonTestSchema)
        if (!body.ok) return body.response
        return ok(await testButton(ctx, params.siteId, params.buttonId, body.data))
    },
    { permission: "marketing.configure" },
)
