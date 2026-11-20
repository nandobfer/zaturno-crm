import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { branchUpdateSchema } from "@/features/companies/schemas"
import { updateBranch } from "@/features/companies/services/branch-service"

export const PATCH = withAuthRoute<{ id: string; branchId: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, branchUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateBranch(params.id, params.branchId, body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "branches.edit" },
)
