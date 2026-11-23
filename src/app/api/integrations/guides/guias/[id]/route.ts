import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { guideStatusSchema } from "@/features/guides/schemas"
import { getGuideDetail, setGuideStatus } from "@/features/guides/services/guide-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/guides/guias/{id} — rascunho, vigente, histórico, alvos ausentes e `rev`. */
export const GET = withAuthRoute<{ id: string }>(async ({ params }) => ok(await getGuideDetail(params.id)), { permission: "integrations.guides.view" })

/** PATCH /api/integrations/guides/guias/{id} — `{ rev, ativo?, arquivado? }`: ativar/desativar, arquivar/desarquivar. */
export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, guideStatusSchema)
        if (!body.ok) return body.response
        return ok(await setGuideStatus(params.id, body.data, auth))
    },
    { permission: "integrations.guides.edit" },
)
