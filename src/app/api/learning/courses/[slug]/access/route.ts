import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { courseAccessChangeSchema } from "@/features/learning/schemas/learning.schema"
import { setCourseAccess } from "@/features/learning/services/course-access-service"

/** PATCH — uma marcação do acesso (todas as empresas, uma empresa ou um perfil). Grava na hora. */
export const PATCH = learningRoute<{ slug: string }>(async ({ req, params, auth }) => {
    const body = await parseBody(req, courseAccessChangeSchema)
    if (!body.ok) return body.response
    return ok(await setCourseAccess(params.slug, body.data, auth))
})
