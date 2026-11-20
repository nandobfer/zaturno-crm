import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { revokeApiToken } from "@/features/data-sources/services/api-tokens"

export const runtime = "nodejs"

/** DELETE /api/{slug}/settings/data-sources/tokens/{tokenId} — revoga o token (não volta). */
export const DELETE = withCompanyRoute<{ tokenId: string }>(
    async ({ ctx, params }) => {
        await revokeApiToken(ctx, params.tokenId)
        return ok({ revogado: true })
    },
    { permission: "settings.datasources.manage" },
)
