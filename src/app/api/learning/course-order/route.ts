import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { idListSchema } from "@/features/learning/schemas/learning.schema"
import { reorderCourses } from "@/features/learning/services/course-service"

/** PATCH /api/learning/course-order — lista COMPLETA de ids na nova ordem (409 se a lista mudou). */
export const PATCH = learningRoute(async ({ req, auth }) => {
    const body = await parseBody(req, idListSchema)
    if (!body.ok) return body.response
    return ok(await reorderCourses(body.data.ids, auth))
})
