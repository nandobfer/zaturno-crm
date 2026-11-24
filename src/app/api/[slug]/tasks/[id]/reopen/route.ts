import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { reopenTask } from "@/features/tasks/services/task-service"

export const runtime = "nodejs"

/** POST /api/{slug}/tasks/{id}/reopen — reabre a tarefa concluída (desfaz a conclusão, ZC-40). */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await reopenTask(ctx, params.id)), { permission: "agenda.own" })
