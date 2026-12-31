import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { consentRevokeSchema } from "@/features/marketing/schemas"
import { revokeConsent } from "@/features/marketing/services/consent-service"

/** POST /api/{slug}/contacts/{contactId}/marketing/revoke — encerra a autorização da finalidade na hora. */
export const POST = withCompanyRoute<{ contactId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, consentRevokeSchema)
        if (!body.ok) return body.response
        return ok(await revokeConsent(ctx, params.contactId, body.data.finalidade))
    },
    { permission: "marketing.consent" },
)
