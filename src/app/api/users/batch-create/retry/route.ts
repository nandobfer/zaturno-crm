import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { batchRetrySchema } from "@/features/users/schemas"
import { retryBatch } from "@/features/users/services/batch-create-service"

/** Até 200 contas, 5 por vez, numa requisição: folga além do padrão da função. */
export const maxDuration = 60

/** POST /api/users/batch-create/retry — cadastra de novo só quem falhou e ainda não está no CRM. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, batchRetrySchema)
        if (!body.ok) return body.response
        return ok(await retryBatch(body.data, auth))
    },
    { permission: "users.invite_batch" },
)
