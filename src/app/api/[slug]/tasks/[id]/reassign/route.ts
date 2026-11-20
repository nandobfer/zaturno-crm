import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { taskReassignSchema } from "@/features/tasks/schemas"
import { reassignTask } from "@/features/tasks/services/task-service"

export const runtime = "nodejs"

/** POST /api/{slug}/tasks/{id}/reassign — repassa a tarefa (só com `agenda.team`, para vendedores das filiais do escopo). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, taskReassignSchema)
        if (!body.ok) return body.response
        return ok(await reassignTask(ctx, params.id, body.data))
    },
    { permission: "agenda.team" },
)
