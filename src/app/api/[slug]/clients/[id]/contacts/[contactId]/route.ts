import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { contactUpdateSchema } from "@/features/clients/schemas"
import { removeContact, updateContact } from "@/features/clients/services/contact-service"

type Params = { id: string; contactId: string }

export const PATCH = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, contactUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateContact(ctx, params.id, params.contactId, body.data))
    },
    { permission: "clients.edit" },
)

export const DELETE = withCompanyRoute<Params>(
    async ({ ctx, params }) => ok(await removeContact(ctx, params.id, params.contactId)),
    { permission: "clients.edit" },
)
