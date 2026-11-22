import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { companyUserLinkUpdateSchema } from "@/features/company-users/schemas"
import { unlinkCompanyUser, updateCompanyLink } from "@/features/company-users/services/company-user-service"

type Params = { id: string }

/**
 * PATCH /api/{slug}/users/{id} — perfis, regionais e filiais do vínculo com ESTA empresa.
 * DELETE — remove SÓ o vínculo com esta empresa (a conta e as outras empresas continuam). `company.users.edit`.
 */
export const PATCH = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, companyUserLinkUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateCompanyLink(ctx, params.id, body.data))
    },
    { permission: "company.users.edit" },
)

export const DELETE = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await unlinkCompanyUser(ctx, params.id)), {
    permission: "company.users.edit",
})
