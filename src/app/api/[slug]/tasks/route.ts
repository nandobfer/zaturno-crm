import { created, ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { taskInputSchema, taskQuerySchema } from "@/features/tasks/schemas"
import { createTask, listTasks } from "@/features/tasks/services/task-service"

export const runtime = "nodejs"

/** GET /api/{slug}/tasks — tarefas da pessoa (`visao=minha`) ou da equipe (`visao=equipe`, com `agenda.team`; senão 403). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = taskQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["vendedor"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listTasks(ctx, parsed.data))
    },
    { permission: "agenda.own" },
)

/** POST /api/{slug}/tasks — nova tarefa (para si; para outra pessoa só com `agenda.team`, que registra o repasse). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, taskInputSchema)
        if (!body.ok) return body.response
        return created(await createTask(ctx, body.data))
    },
    { permission: "agenda.own" },
)
