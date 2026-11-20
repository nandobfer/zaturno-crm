import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { memoryInputSchema } from "@/features/clients/schemas"
import { addMemory } from "@/features/clients/services/memory-service"

/** POST /api/{slug}/clients/{id}/memories — até 8 ativas, 10–160 caracteres, sem duplicata. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, memoryInputSchema)
        if (!body.ok) return body.response
        return created(await addMemory(ctx, params.id, body.data.texto))
    },
    { permission: "clients.memories" },
)
