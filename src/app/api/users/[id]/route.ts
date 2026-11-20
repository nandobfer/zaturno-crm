import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { userUpdateSchema } from "@/features/users/schemas"
import { deleteUser, updateUser } from "@/features/users/services/user-admin-service"

export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, userUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateUser(params.id, body.data, auth))
    },
    { permission: "users.edit" },
)

/** DELETE /api/users/[id] — exclusão definitiva (perfil e atribuição); `users.edit` como no Smart Desk. */
export const DELETE = withAuthRoute<{ id: string }>(
    async ({ auth, params }) => {
        await deleteUser(params.id, auth)
        return ok({ id: params.id })
    },
    { permission: "users.edit" },
)
