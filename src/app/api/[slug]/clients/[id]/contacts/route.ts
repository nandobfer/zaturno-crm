import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { contactInputSchema } from "@/features/clients/schemas"
import { addContact } from "@/features/clients/services/contact-service"

/** POST /api/{slug}/clients/{id}/contacts — novo contato (celular padronizado, um principal). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, contactInputSchema)
        if (!body.ok) return body.response
        return created(await addContact(ctx, params.id, body.data))
    },
    { permission: "clients.edit" },
)
