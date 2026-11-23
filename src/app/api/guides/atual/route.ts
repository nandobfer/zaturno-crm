import { fail, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { resolveOpenCompany } from "@/features/assistant/server/route"
import { guideCurrentQuerySchema } from "@/features/guides/schemas"
import { getCurrentGuide } from "@/features/guides/services/guide-runtime-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/guides/atual?caminho=/acme/dashboard&slug=acme — guia ativo da tela de quem está logado (ZC-24) e se ele
 * abre sozinho. Com `slug`, a empresa é resolvida no servidor (sem acesso → 404 genérica). Sem guia → `guia: null`.
 */
export const GET = withAuthRoute(async ({ req, auth }) => {
    const query = guideCurrentQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
    if (!query.success) return fail(400, "Tela inválida", "VALIDATION_ERROR")
    await resolveOpenCompany(auth, query.data.slug)
    return ok(await getCurrentGuide(query.data.caminho, auth.userId))
})
