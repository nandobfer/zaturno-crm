import { created, fail, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { landingPublishSchema } from "@/features/landing/schemas"
import { getLandingOverview, getLandingVersion, publishLandingVersion } from "@/features/landing/services/landing-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/landing/versions — vigente + histórico; `?versao=N` devolve o conteúdo de uma versão (404 se não existir). */
export const GET = withAuthRoute(
    async ({ req }) => {
        const raw = req.nextUrl.searchParams.get("versao")
        if (raw === null) return ok(await getLandingOverview())
        const versao = Number(raw)
        if (!Number.isInteger(versao) || versao < 1) return fail(400, "Versão inválida", "VALIDATION_ERROR")
        const found = await getLandingVersion(versao)
        return found ? ok(found) : fail(404, "Versão não encontrada", "NOT_FOUND")
    },
    { permission: "integrations.landing.view" },
)

/** POST /api/integrations/landing/versions — publica uma nova versão da página de apresentação. 400 sem mudança; 409 em corrida. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, landingPublishSchema)
        if (!body.ok) return body.response
        return created(await publishLandingVersion(body.data, auth))
    },
    { permission: "integrations.landing.edit" },
)
