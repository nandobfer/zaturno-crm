import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { systemApiTokenInputSchema } from "@/features/data-sources/schemas"
import { createSystemApiToken, listSystemApiTokens } from "@/features/data-sources/services/system-api-tokens"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PERMISSION = "integrations.crm_api.tokens" as const

/** GET /api/integrations/crm_api/tokens — tokens do sistema ativos (sem o valor), com as empresas. */
export const GET = withAuthRoute(async () => ok(await listSystemApiTokens()), { permission: PERMISSION })

/** POST /api/integrations/crm_api/tokens — gera um token do sistema; o valor só vem nesta resposta. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, systemApiTokenInputSchema)
        if (!body.ok) return body.response
        return created(await createSystemApiToken({ userId: auth.userId, authId: auth.authId }, body.data))
    },
    { permission: PERMISSION },
)
