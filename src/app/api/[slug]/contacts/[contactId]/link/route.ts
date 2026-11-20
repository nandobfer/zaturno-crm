import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { linkContactSchema } from "@/features/conversations/schemas"
import { linkContact } from "@/features/conversations/services/conversation-service"

/** POST /api/{slug}/contacts/{contactId}/link — vincula contato não identificado (não cria lead). */
export const POST = withCompanyRoute<{ contactId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, linkContactSchema)
        if (!body.ok) return body.response
        return ok(await linkContact(ctx, params.contactId, body.data))
    },
    { permission: "clients.edit" },
)
