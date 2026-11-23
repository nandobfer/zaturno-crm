import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { guideCreateSchema, guideListQuerySchema } from "@/features/guides/schemas"
import { createGuide, listGuides } from "@/features/guides/services/guide-service"
import { ensureFactoryGuides } from "@/features/guides/services/guide-factory"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/integrations/guides/guias — guias da integração "Guias" (ZC-24), `?situacao=ativos|inativos|arquivados`.
 * `aviso`: falha ao publicar os guias de fábrica neste ambiente (o dono acompanha aqui, não só no log).
 */
export const GET = withAuthRoute(
    async ({ req }) => {
        const query = guideListQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        const aviso = await ensureFactoryGuides()
        return ok({ guias: await listGuides(query.success ? query.data.situacao : "todos"), aviso })
    },
    { permission: "integrations.guides.view" },
)

/** POST /api/integrations/guides/guias — cria o guia de uma rota (inativo, com rascunho). 409 se a rota já tem guia. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, guideCreateSchema)
        if (!body.ok) return body.response
        return created(await createGuide(body.data, auth))
    },
    { permission: "integrations.guides.edit" },
)
