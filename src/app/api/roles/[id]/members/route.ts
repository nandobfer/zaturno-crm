import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { roleMembersSchema } from "@/features/roles/schemas/role.schema"
import { setRoleMembers } from "@/features/roles/services/role-service"

/**
 * PUT /api/roles/[id]/members — lista COMPLETA de membros. Define o perfil e distribui acesso
 * numa operação: exige `roles.edit` e `users.edit`. Cada entrada/saída grava a atribuição
 * (`users.atribuicao`) pelo serviço de usuários (hierarquia e autoalteração garantidas lá).
 */
export const PUT = withAuthRoute<{ id: string }>(
    async ({ req, params, auth }) => {
        const body = await parseBody(req, roleMembersSchema)
        if (!body.ok) return body.response
        return ok(await setRoleMembers(params.id, body.data.membros, auth))
    },
    { permission: "roles.edit" },
)
