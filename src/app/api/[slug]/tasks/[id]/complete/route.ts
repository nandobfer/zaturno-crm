import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { completeTask } from "@/features/tasks/services/task-service"

export const runtime = "nodejs"

/** POST /api/{slug}/tasks/{id}/complete — conclui a tarefa aberta. */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await completeTask(ctx, params.id)), { permission: "agenda.own" })
