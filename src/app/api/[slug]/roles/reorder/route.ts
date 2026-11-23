import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { companyRoleReorderSchema } from "@/features/company-roles/schemas"
import { reorderCompanyRoles } from "@/features/company-roles/services/company-role-service"

/** PUT /api/{slug}/roles/reorder — nova ordem (= hierarquia) dos perfis da empresa, do mais alto ao mais baixo (`company.roles.edit`). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, companyRoleReorderSchema)
        if (!body.ok) return body.response
        return ok(await reorderCompanyRoles(ctx, body.data.ordem))
    },
    { permission: "company.roles.edit" },
)
