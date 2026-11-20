import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { coverBodySchema } from "@/features/learning/schemas/learning.schema"
import { confirmLessonCover, presignLessonCover, resetLessonCover } from "@/features/learning/services/media-service"

type Params = { id: string }

export const POST = learningRoute<Params>(async ({ req, params, auth }) => {
    const body = await parseBody(req, coverBodySchema)
    if (!body.ok) return body.response
    if (body.data.acao === "presign") return ok(await presignLessonCover(params.id, body.data))
    return ok(await confirmLessonCover(params.id, body.data, auth))
})

/** DELETE — "Usar o quadro do vídeo". */
export const DELETE = learningRoute<Params>(async ({ params, auth }) => ok(await resetLessonCover(params.id, auth)))
