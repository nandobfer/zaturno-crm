import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { userCreateSchema } from "@/features/users/schemas"
import { createUser, listUsers } from "@/features/users/services/user-admin-service"

export const GET = withAuthRoute(async ({ auth }) => ok(await listUsers(auth)), { permission: "users.view" })

/**
 * POST /api/users — cria a conta (senha inicial ou, ZC-82, sem senha com o convite por e-mail), o perfil e a
 * atribuição. No convite, a resposta traz `convite: { enviado, motivo }`.
 */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, userCreateSchema)
        if (!body.ok) return body.response
        return created(await createUser(body.data, auth))
    },
    { permission: "users.edit" },
)
