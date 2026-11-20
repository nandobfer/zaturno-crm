import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { roleCreateSchema } from "@/features/roles/schemas/role.schema"
import { createRole, listRoles } from "@/features/roles/services/role-service"

/**
 * GET /api/roles — perfis na ordem da hierarquia. Query: `search`, `ativo`, `page`, `limit`
 * (sem `limit` = todos).
 *
 * Ler é mais permissivo que editar: quem distribui perfis (`users.edit`) e quem os visualiza
 * (`roles.view`) recebem o documento inteiro; quem só lista usuários (`users.view`) recebe
 * `{_id, nome, cor, ativo}` (filtros e chips da tela de Usuários).
 */
export const GET = withAuthRoute(
    async ({ req, auth }) => {
        const params = req.nextUrl.searchParams
        const ativo = params.get("ativo")
        const page = Number.parseInt(params.get("page") ?? "1", 10)
        const limit = Number.parseInt(params.get("limit") ?? "", 10)
        return ok(
            await listRoles(auth, {
                search: params.get("search"),
                ativo: ativo === null ? undefined : ativo === "true",
                page: Number.isFinite(page) && page > 0 ? page : 1,
                limit: Number.isFinite(limit) && limit > 0 ? limit : 0,
            }),
        )
    },
    { anyPermission: ["roles.view", "users.view", "users.edit"] },
)

/** POST /api/roles — cria um perfil (slug `admin` reservado; entra no pé da hierarquia). */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, roleCreateSchema)
        if (!body.ok) return body.response
        return created(await createRole(body.data, auth))
    },
    { permission: "roles.edit" },
)
