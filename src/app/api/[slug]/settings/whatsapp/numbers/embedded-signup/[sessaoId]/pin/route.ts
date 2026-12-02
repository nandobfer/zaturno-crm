import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { embeddedSignupPinSchema } from "@/features/whatsapp/numbers/schemas"
import { submitEmbeddedSignupPin } from "@/features/whatsapp/embedded-signup/pin-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/{slug}/settings/whatsapp/numbers/embedded-signup/{sessaoId}/pin — conclui a conexão com o PIN de duas etapas
 * (201 com o número). PIN errado = 422 no campo `twoStepPin`; conexão vencida = 410.
 */
export const POST = withCompanyRoute<{ sessaoId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, embeddedSignupPinSchema)
        if (!body.ok) return body.response
        return ok({ number: await submitEmbeddedSignupPin(ctx, params.sessaoId, body.data) }, { status: 201 })
    },
    { permission: "settings.whatsapp.edit" },
)
