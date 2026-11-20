import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { userInputSchema } from "@/features/users/schemas"
import { createUser, listUsers } from "@/features/users/services/user-admin-service"

export const GET = withAuthRoute(async ({ auth }) => ok(await listUsers(auth)), { permission: "users.view" })

/** POST /api/users — cria o perfil (id de conta gerado) com a atribuição. TODO(Auth.js): conta de login. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, userInputSchema)
        if (!body.ok) return body.response
        return created(await createUser(body.data, auth))
    },
    { permission: "users.edit" },
)
