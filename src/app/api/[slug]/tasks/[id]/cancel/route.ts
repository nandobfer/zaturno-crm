import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { taskCancelSchema } from "@/features/tasks/schemas"
import { cancelTask } from "@/features/tasks/services/task-service"

export const runtime = "nodejs"

/** POST /api/{slug}/tasks/{id}/cancel — cancela a tarefa, com o motivo. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, taskCancelSchema)
        if (!body.ok) return body.response
        return ok(await cancelTask(ctx, params.id, body.data))
    },
    { permission: "agenda.own" },
)
