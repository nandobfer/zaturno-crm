import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { systemApiTokenUpdateSchema } from "@/features/data-sources/schemas"
import { revokeSystemApiToken, updateSystemApiToken } from "@/features/data-sources/services/system-api-tokens"

export const runtime = "nodejs"

const PERMISSION = "integrations.crm_api.tokens" as const

/** PATCH /api/integrations/crm_api/tokens/{tokenId} — empresas e entidades do token (o valor não muda). */
export const PATCH = withAuthRoute<{ tokenId: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, systemApiTokenUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateSystemApiToken({ userId: auth.userId, authId: auth.authId }, params.tokenId, body.data))
    },
    { permission: PERMISSION },
)

/** DELETE /api/integrations/crm_api/tokens/{tokenId} — revoga o token do sistema (não volta). */
export const DELETE = withAuthRoute<{ tokenId: string }>(
    async ({ auth, params }) => {
        await revokeSystemApiToken({ userId: auth.userId, authId: auth.authId }, params.tokenId)
        return ok({ revogado: true })
    },
    { permission: PERMISSION },
)
