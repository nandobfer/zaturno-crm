import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { idListSchema } from "@/features/learning/schemas/learning.schema"
import { reorderLessons } from "@/features/learning/services/lesson-service"

/** PATCH — lista COMPLETA de aulas na nova ordem (409 se a lista mudou). */
export const PATCH = learningRoute<{ slug: string }>(async ({ req, params, auth }) => {
    const body = await parseBody(req, idListSchema)
    if (!body.ok) return body.response
    return ok(await reorderLessons(params.slug, body.data.ids, auth))
})
