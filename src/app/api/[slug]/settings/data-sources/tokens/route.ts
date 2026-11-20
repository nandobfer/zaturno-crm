import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { apiTokenInputSchema } from "@/features/data-sources/schemas"
import { createApiToken, listApiTokens } from "@/features/data-sources/services/api-tokens"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/data-sources/tokens — tokens ativos da API de entrada (sem o valor). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listApiTokens(ctx)), { permission: "settings.datasources.view" })

/** POST /api/{slug}/settings/data-sources/tokens — gera um token; o valor só vem nesta resposta. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, apiTokenInputSchema)
        if (!body.ok) return body.response
        return created(await createApiToken(ctx, body.data))
    },
    { permission: "settings.datasources.manage" },
)
