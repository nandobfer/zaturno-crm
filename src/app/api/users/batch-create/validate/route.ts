import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { batchCreateSchema } from "@/features/users/schemas"
import { reviewBatch } from "@/features/users/services/batch-create-service"

/** POST /api/users/batch-create/validate — revisão do cadastro em lote: classifica cada linha, sem gravar. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, batchCreateSchema)
        if (!body.ok) return body.response
        return ok(await reviewBatch(body.data, auth))
    },
    { permission: "users.invite_batch" },
)
