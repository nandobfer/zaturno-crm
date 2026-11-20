import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { lessonContentSchema } from "@/features/learning/schemas/learning.schema"
import { deleteLesson, getLesson, updateLesson } from "@/features/learning/services/lesson-service"

type Params = { id: string }

export const GET = learningRoute<Params>(async ({ params }) => ok(await getLesson(params.id)))

export const PATCH = learningRoute<Params>(async ({ req, params, auth }) => {
    const body = await parseBody(req, lessonContentSchema)
    if (!body.ok) return body.response
    return ok(await updateLesson(params.id, body.data, auth))
})

/** DELETE — só em rascunho ou sem ninguém com progresso (409). */
export const DELETE = learningRoute<Params>(async ({ params, auth }) => ok(await deleteLesson(params.id, auth)))
