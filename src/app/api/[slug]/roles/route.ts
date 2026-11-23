import { created, ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { createCompanyRole, listCompanyRoles } from "@/features/company-roles/services/company-role-service"

/**
 * GET /api/{slug}/roles — perfis DESTA empresa na ordem (= hierarquia) dela, com o perfil do dono no topo em leitura
 * (`company.roles.view`). Garante o nascimento dos perfis (idempotente). Filtros: `?search=` e `?ativo=true|false`.
 * POST — cria perfil da empresa (`company.roles.edit`; 403 `UNGRANTABLE`, 400 `FORBIDDEN_PERMISSION_MODULE`, 409 `ROLE_EXISTS`).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const params = req.nextUrl.searchParams
        const ativo = params.get("ativo")
        return ok(await listCompanyRoles(ctx, { search: params.get("search"), ativo: ativo === "true" ? true : ativo === "false" ? false : undefined }))
    },
    { permission: "company.roles.view" },
)

export const POST = withCompanyRoute(async ({ req, ctx }) => created(await createCompanyRole(ctx, await req.json().catch(() => null))), {
    permission: "company.roles.edit",
})
