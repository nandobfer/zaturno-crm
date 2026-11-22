import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { branchUpdateSchema } from "@/features/companies/schemas"
import { updateBranch } from "@/features/companies/services/branch-service"

/** Filial de OUTRA empresa → 404 (a busca é por `{ _id, companyId }`); reativar no teto do plano → 409. */
export const PATCH = withCompanyRoute<{ branchId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, branchUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateBranch(String(ctx.companyId), params.branchId, body.data, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.branches.edit" },
)
