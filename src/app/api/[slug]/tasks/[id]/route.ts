import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { taskUpdateSchema } from "@/features/tasks/schemas"
import { getTask, updateTask } from "@/features/tasks/services/task-service"

export const runtime = "nodejs"

/** GET /api/{slug}/tasks/{id} — tarefa com o histórico (própria ou da equipe no escopo; senão 404). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getTask(ctx, params.id)), { permission: "agenda.own" })

/** PATCH /api/{slug}/tasks/{id} — título, prazo ou lead (só tarefa aberta). */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, taskUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateTask(ctx, params.id, body.data))
    },
    { permission: "agenda.own" },
)
