import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { completeLesson } from "@/features/learning/services/student-progress-service"

/** POST /api/learning/me/progress/{aulaId}/complete — "Marcar como concluída" (idempotente). */
export const POST = withAuthRoute<{ aulaId: string }>(async ({ auth, params }) => ok(await completeLesson(auth, params.aulaId)))
