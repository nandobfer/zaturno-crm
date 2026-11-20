import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { coverBodySchema } from "@/features/learning/schemas/learning.schema"
import { confirmCourseCover, presignCourseCover, resetCourseCover } from "@/features/learning/services/media-service"

type Params = { slug: string }

/** POST — `acao: "presign"` devolve o PUT assinado; `acao: "confirm"` grava a capa enviada. */
export const POST = learningRoute<Params>(async ({ req, params, auth }) => {
    const body = await parseBody(req, coverBodySchema)
    if (!body.ok) return body.response
    if (body.data.acao === "presign") return ok(await presignCourseCover(params.slug, body.data))
    return ok(await confirmCourseCover(params.slug, body.data, auth))
})

/** DELETE — "Usar a da primeira aula". */
export const DELETE = learningRoute<Params>(async ({ params, auth }) => ok(await resetCourseCover(params.slug, auth)))
