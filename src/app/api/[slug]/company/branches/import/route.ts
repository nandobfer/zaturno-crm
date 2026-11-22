import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { importBranches } from "@/features/companies/services/branch-import"

/** POST /api/{slug}/company/branches/import — revalida e grava só as linhas válidas; audita os totais. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        const actor = { userId: ctx.auth.userId, authId: ctx.auth.authId }
        return ok(await importBranches(String(ctx.companyId), body.data.rows, actor, body.data.arquivoNome))
    },
    { permission: "company.branches.import" },
)
