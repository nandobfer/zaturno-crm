import { created, fail, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { legalPublishSchema } from "@/features/legal/schemas"
import { getLegalOverview, getLegalVersion, publishLegalVersion } from "@/features/legal/services/legal-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/termos/versions — vigente + histórico; `?versao=N` devolve o texto de uma versão (404 se não existir). */
export const GET = withAuthRoute(
    async ({ req }) => {
        const raw = req.nextUrl.searchParams.get("versao")
        if (raw === null) return ok(await getLegalOverview())
        const versao = Number(raw)
        if (!Number.isInteger(versao) || versao < 1) return fail(400, "Versão inválida", "VALIDATION_ERROR")
        const found = await getLegalVersion(versao)
        return found ? ok(found) : fail(404, "Versão não encontrada", "NOT_FOUND")
    },
    { permission: "integrations.termos.view" },
)

/** POST /api/integrations/termos/versions — publica uma nova versão; todos os usuários precisarão aceitá-la. 409 em corrida. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, legalPublishSchema)
        if (!body.ok) return body.response
        return created(await publishLegalVersion(body.data, auth))
    },
    { permission: "integrations.termos.edit" },
)
