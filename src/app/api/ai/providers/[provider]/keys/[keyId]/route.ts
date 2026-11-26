import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { updateAiApiKeySchema } from "@/features/ai/api-keys"
import { keyRingProvider, removeAiApiKey, updateAiApiKey } from "@/features/ai/server/api-keys"

/** PATCH /api/ai/providers/{provider}/keys/{keyId} — renomear e/ou substituir o segredo. Auditado. */
export const PATCH = withAuthRoute<{ provider: string; keyId: string }>(
    async ({ req, auth, params }) => {
        const provider = keyRingProvider(params.provider)
        const body = await parseBody(req, updateAiApiKeySchema)
        if (!body.ok) return body.response
        return ok(await updateAiApiKey(provider, params.keyId, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)

/** DELETE /api/ai/providers/{provider}/keys/{keyId} — remove a chave (a última em uso só quando é a única cadastrada). Auditado. */
export const DELETE = withAuthRoute<{ provider: string; keyId: string }>(async ({ auth, params }) => ok(await removeAiApiKey(keyRingProvider(params.provider), params.keyId, auth)), { permission: "integrations.ai.edit" })
