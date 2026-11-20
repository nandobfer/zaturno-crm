import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { created } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { courseCreateSchema } from "@/features/learning/schemas/learning.schema"
import { createCourse, listCourses } from "@/features/learning/services/course-service"

/** GET /api/learning/courses — cursos na ordem do Aprender. */
export const GET = learningRoute(async () => ok(await listCourses()))

/** POST /api/learning/courses — cria o curso em rascunho, para todas as empresas e nenhum perfil. */
export const POST = learningRoute(async ({ req, auth }) => {
    const body = await parseBody(req, courseCreateSchema)
    if (!body.ok) return body.response
    return created(await createCourse(body.data, auth))
})
