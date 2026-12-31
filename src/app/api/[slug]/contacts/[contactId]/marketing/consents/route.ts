import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { consentRegisterSchema } from "@/features/marketing/schemas"
import { getContactConsents, registerConsent } from "@/features/marketing/services/consent-service"

/** GET /api/{slug}/contacts/{contactId}/marketing/consents — `marketing.view` ou `marketing.consent`. */
export const GET = withCompanyRoute<{ contactId: string }>(async ({ ctx, params }) => ok(await getContactConsents(ctx, params.contactId)))

/** POST — registra uma manifestação que o contato já fez (autorização ou recusa). */
export const POST = withCompanyRoute<{ contactId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, consentRegisterSchema)
        if (!body.ok) return body.response
        return ok(await registerConsent(ctx, params.contactId, body.data))
    },
    { permission: "marketing.consent" },
)
