import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { resetProgress } from "@/features/learning/services/student-progress-service"

/** POST /api/learning/me/progress/reset — apaga só o progresso dos cursos liberados agora. */
export const POST = withAuthRoute(async ({ auth }) => ok(await resetProgress(auth)))
