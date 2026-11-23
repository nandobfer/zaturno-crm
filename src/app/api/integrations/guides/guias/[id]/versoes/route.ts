import { created } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { guidePublishSchema } from "@/features/guides/schemas"
import { publishGuide } from "@/features/guides/services/guide-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/integrations/guides/guias/{id}/versoes — `{ rev, notas, reexibir, conteudo? }`: publica o rascunho (ou o
 * conteúdo enviado) como versão nova e ativa. 400 `GUIDE_UNCHANGED` sem mudança; 409 `VERSION_CONFLICT` em corrida.
 */
export const POST = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, guidePublishSchema)
        if (!body.ok) return body.response
        return created(await publishGuide(params.id, body.data, auth))
    },
    { permission: "integrations.guides.edit" },
)
