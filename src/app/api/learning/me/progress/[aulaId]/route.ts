import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { positionSchema } from "@/features/learning/schemas/student.schema"
import { saveLessonPosition } from "@/features/learning/services/student-progress-service"

/** PUT /api/learning/me/progress/{aulaId} — posição do vídeo e ponto mais adiante; conclui sozinho aos 90%. */
export const PUT = withAuthRoute<{ aulaId: string }>(async ({ req, auth, params }) => {
    const body = await parseBody(req, positionSchema)
    if (!body.ok) return body.response
    return ok(await saveLessonPosition(auth, params.aulaId, body.data))
})
