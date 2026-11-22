import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { companyUserCreateSchema } from "@/features/company-users/schemas"
import { createCompanyUser, listCompanyUsers } from "@/features/company-users/services/company-user-service"

/**
 * GET /api/{slug}/users — usuários vinculados a esta empresa (`company.users.view`).
 * POST — cadastra quem ainda não tem conta, já vinculado a esta empresa (`company.users.edit`; 409 `EMAIL_TAKEN`).
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listCompanyUsers(ctx)), { permission: "company.users.view" })

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, companyUserCreateSchema)
        if (!body.ok) return body.response
        return created(await createCompanyUser(ctx, body.data))
    },
    { permission: "company.users.edit" },
)
