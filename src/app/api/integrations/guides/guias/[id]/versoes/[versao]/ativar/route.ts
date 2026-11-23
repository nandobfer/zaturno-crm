import { fail, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { guideActivateVersionSchema } from "@/features/guides/schemas"
import { activateGuideVersion } from "@/features/guides/services/guide-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/integrations/guides/guias/{id}/versoes/{versao}/ativar — `{ rev }`: Tornar ativa (reativa a versão, auditado). */
export const POST = withAuthRoute<{ id: string; versao: string }>(
    async ({ req, auth, params }) => {
        const versao = Number(params.versao)
        if (!Number.isInteger(versao) || versao < 1) return fail(400, "Versão inválida", "VALIDATION_ERROR")
        const body = await parseBody(req, guideActivateVersionSchema)
        if (!body.ok) return body.response
        return ok(await activateGuideVersion(params.id, versao, body.data.rev, auth))
    },
    { permission: "integrations.guides.edit" },
)
