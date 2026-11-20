import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { uncompleteLesson } from "@/features/learning/services/student-progress-service"

/** POST /api/learning/me/progress/{aulaId}/uncomplete — "Desmarcar conclusão" (só log, sem auditoria). */
export const POST = withAuthRoute<{ aulaId: string }>(async ({ auth, params }) => ok(await uncompleteLesson(auth, params.aulaId)))
