import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { discardEmbeddedSignupSession } from "@/features/whatsapp/embedded-signup/pin-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** DELETE /api/{slug}/settings/whatsapp/numbers/embedded-signup/{sessaoId} — desiste da conexão que esperava o PIN. */
export const DELETE = withCompanyRoute<{ sessaoId: string }>(
    async ({ ctx, params }) => {
        await discardEmbeddedSignupSession(ctx, params.sessaoId)
        return ok({ removida: true })
    },
    { permission: "settings.whatsapp.edit" },
)
