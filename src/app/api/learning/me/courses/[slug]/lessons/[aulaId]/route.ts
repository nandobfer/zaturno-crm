import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getStudentLesson } from "@/features/learning/services/student-catalog"

/** GET /api/learning/me/courses/{slug}/lessons/{aulaId} — aula com a URL assinada do vídeo (só para quem vê o curso). */
export const GET = withAuthRoute<{ slug: string; aulaId: string }>(async ({ auth, params }) => ok(await getStudentLesson(auth, params.slug, params.aulaId)))
