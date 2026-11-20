import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getStudentCatalog } from "@/features/learning/services/student-catalog"

/** GET /api/learning/me/catalog — cursos liberados para a pessoa, com aulas, categorias e o progresso dela. */
export const GET = withAuthRoute(async ({ auth }) => ok(await getStudentCatalog(auth)))
