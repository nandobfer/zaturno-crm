import { fail, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { homeQuerySchema } from "@/features/learning/schemas/student.schema"
import { getStudentHome } from "@/features/learning/services/student-home"

/** GET /api/learning/me/home?empresa=&tela= — continuar/comece por aqui, números e a ajuda da tela de origem. */
export const GET = withAuthRoute(async ({ req, auth }) => {
    const params = req.nextUrl.searchParams
    const parsed = homeQuerySchema.safeParse({ empresa: params.get("empresa") ?? undefined, tela: params.get("tela") ?? undefined })
    if (!parsed.success) return fail(400, "Dados inválidos", "VALIDATION_ERROR", parsed.error.issues)
    return ok(await getStudentHome(auth, parsed.data))
})
