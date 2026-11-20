import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { roleReorderSchema } from "@/features/roles/schemas/role.schema"
import { reorderRoles } from "@/features/roles/services/role-service"

/**
 * PUT /api/roles/reorder — a POSIÇÃO na lista é a hierarquia (modelo do Discord). Recebe um
 * SUBCONJUNTO e faz splice nos índices que esses perfis já ocupavam.
 */
export const PUT = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, roleReorderSchema)
        if (!body.ok) return body.response
        return ok(await reorderRoles(body.data.ordem, auth))
    },
    { permission: "roles.edit" },
)
