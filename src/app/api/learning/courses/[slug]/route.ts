import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { courseDataSchema } from "@/features/learning/schemas/learning.schema"
import { deleteCourse, getCourse, updateCourse } from "@/features/learning/services/course-service"

type Params = { slug: string }

export const GET = learningRoute<Params>(async ({ params }) => ok(await getCourse(params.slug)))

/** PATCH — salva os Dados (inclui o endereço/slug e a marca de boas-vindas). */
export const PATCH = learningRoute<Params>(async ({ req, params, auth }) => {
    const body = await parseBody(req, courseDataSchema)
    if (!body.ok) return body.response
    return ok(await updateCourse(params.slug, body.data, auth))
})

/** DELETE — só em rascunho ou sem ninguém com progresso (409). */
export const DELETE = learningRoute<Params>(async ({ params, auth }) => ok(await deleteCourse(params.slug, auth)))
