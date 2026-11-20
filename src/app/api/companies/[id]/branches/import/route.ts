import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { importBranches } from "@/features/companies/services/branch-import"

/** POST /api/companies/{id}/branches/import — revalida e grava só as linhas válidas; audita os totais. */
export const POST = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        const actor = { userId: auth.userId, authId: auth.authId }
        return ok(await importBranches(params.id, body.data.rows, actor, body.data.arquivoNome))
    },
    { permission: "branches.import" },
)
