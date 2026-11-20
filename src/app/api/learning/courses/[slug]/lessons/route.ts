import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { created } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { lessonContentSchema } from "@/features/learning/schemas/learning.schema"
import { createLesson, listLessons } from "@/features/learning/services/lesson-service"

type Params = { slug: string }

export const GET = learningRoute<Params>(async ({ params }) => ok(await listLessons(params.slug)))

/** POST — "Nova aula" → Salvar (a aula só passa a existir aqui ou no primeiro envio de vídeo). */
export const POST = learningRoute<Params>(async ({ req, params, auth }) => {
    const body = await parseBody(req, lessonContentSchema)
    if (!body.ok) return body.response
    return created(await createLesson(params.slug, body.data, auth))
})
