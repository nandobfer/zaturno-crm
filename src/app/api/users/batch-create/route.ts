import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { batchCreateSchema } from "@/features/users/schemas"
import { createBatch } from "@/features/users/services/batch-create-service"

/** Até 200 usuários (Mongo), 5 por vez, numa requisição: folga além do padrão da função. */
export const maxDuration = 60

/** POST /api/users/batch-create — cadastra a lista com os mesmos acessos (classifica de novo antes de gravar). */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, batchCreateSchema)
        if (!body.ok) return body.response
        return ok(await createBatch(body.data, auth))
    },
    { permission: "users.invite_batch" },
)
