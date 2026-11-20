import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { categoryUpdateSchema } from "@/features/learning/schemas/learning.schema"
import { updateCategory } from "@/features/learning/services/category-service"

/** PATCH /api/learning/categories/{id} — renomeia ou ativa/desativa. Não há exclusão. */
export const PATCH = learningRoute<{ id: string }>(async ({ req, params, auth }) => {
    const body = await parseBody(req, categoryUpdateSchema)
    if (!body.ok) return body.response
    return ok(await updateCategory(params.id, body.data, auth))
})
