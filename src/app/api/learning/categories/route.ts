import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { created } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { categoryCreateSchema } from "@/features/learning/schemas/learning.schema"
import { createCategory, listCategories } from "@/features/learning/services/category-service"

/** GET /api/learning/categories — categorias com a quantidade de cursos de cada uma. */
export const GET = learningRoute(async () => ok(await listCategories()))

/** POST /api/learning/categories — cria a categoria (nome único sem diferenciar maiúsculas). */
export const POST = learningRoute(async ({ req, auth }) => {
    const body = await parseBody(req, categoryCreateSchema)
    if (!body.ok) return body.response
    return created(await createCategory(body.data, auth))
})
