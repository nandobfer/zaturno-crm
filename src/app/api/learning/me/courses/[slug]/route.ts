import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getStudentCourse } from "@/features/learning/services/student-catalog"

/** GET /api/learning/me/courses/{slug} — detalhe do curso; 404 igual para inexistente, não publicado ou não liberado. */
export const GET = withAuthRoute<{ slug: string }>(async ({ auth, params }) => ok(await getStudentCourse(auth, params.slug)))
