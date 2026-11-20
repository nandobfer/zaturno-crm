import { fail, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { deleteRole, getRole, updateRole } from "@/features/roles/services/role-service"

type Params = { id: string }

/** GET /api/roles/[id] — perfil com posição, contagem de membros e autores (auditoria). */
export const GET = withAuthRoute<Params>(async ({ params }) => ok(await getRole(params.id)), { permission: "roles.view" })

/**
 * PUT /api/roles/[id] — edita conforme a hierarquia. No Administrador só nome, descrição e cor.
 * O schema depende do perfil alvo, por isso a validação acontece no serviço.
 */
export const PUT = withAuthRoute<Params>(
    async ({ req, params, auth }) => {
        let body: unknown
        try {
            body = await req.json()
        } catch {
            return fail(400, "Corpo da requisição inválido", "INVALID_JSON")
        }
        return ok(await updateRole(params.id, body, auth))
    },
    { permission: "roles.edit" },
)

/** DELETE /api/roles/[id] — recusa o Administrador e perfil com membros (409). */
export const DELETE = withAuthRoute<Params>(async ({ params, auth }) => ok(await deleteRole(params.id, auth)), {
    permission: "roles.edit",
})
