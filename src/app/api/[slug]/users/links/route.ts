import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { companyUserLinkSchema } from "@/features/company-users/schemas"
import { linkExistingUser } from "@/features/company-users/services/company-user-service"

/**
 * POST /api/{slug}/users/links — vincula uma conta EXISTENTE a esta empresa, com perfis e filiais dela
 * (`company.users.edit`). Já vinculada: 200 `already-linked` sem alterar; e-mail sem conta: 404 `USER_NOT_FOUND`.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, companyUserLinkSchema)
        if (!body.ok) return body.response
        return ok(await linkExistingUser(ctx, body.data))
    },
    { permission: "company.users.edit" },
)
