import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { taskPostponeSchema } from "@/features/tasks/schemas"
import { postponeTask } from "@/features/tasks/services/task-service"

export const runtime = "nodejs"

/** POST /api/{slug}/tasks/{id}/postpone — adia a tarefa (novo prazo, a partir de hoje). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, taskPostponeSchema)
        if (!body.ok) return body.response
        return ok(await postponeTask(ctx, params.id, body.data))
    },
    { permission: "agenda.own" },
)
