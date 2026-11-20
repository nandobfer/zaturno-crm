import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { getAccessOptions } from "@/features/learning/services/course-access-service"

/** GET /api/learning/access-options — empresas e perfis que podem receber acesso aos cursos. */
export const GET = learningRoute(async () => ok(await getAccessOptions()))
