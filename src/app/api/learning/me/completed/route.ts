import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { listCompleted } from "@/features/learning/services/student-catalog"

/** GET /api/learning/me/completed — aulas concluídas dos cursos liberados, da mais recente para a mais antiga. */
export const GET = withAuthRoute(async ({ auth }) => ok(await listCompleted(auth)))
