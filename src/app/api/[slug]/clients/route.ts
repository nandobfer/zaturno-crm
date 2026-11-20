import { created, ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { clientInputSchema, clientListQuerySchema } from "@/features/clients/schemas"
import { createClient, listClients } from "@/features/clients/services/client-service"

/** GET /api/{slug}/clients — lista no escopo (cursor). POST — cadastro (não cria lead). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = clientListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["filial", "vendedor", "compras", "perfil", "campos", "classe", "recompra", "importancia"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listClients(ctx, parsed.data))
    },
    { permission: "clients.view" },
)

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, clientInputSchema)
        if (!body.ok) return body.response
        return created(await createClient(ctx, body.data))
    },
    { permission: "clients.edit" },
)
