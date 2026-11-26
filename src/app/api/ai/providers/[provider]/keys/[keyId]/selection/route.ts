import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { aiApiKeySelectionSchema } from "@/features/ai/api-keys"
import { keyRingProvider, setAiApiKeySelected } from "@/features/ai/server/api-keys"

/**
 * PATCH /api/ai/providers/{provider}/keys/{keyId}/selection — põe (`selected: true`) ou tira a chave do
 * rodízio (a última em uso não sai: 409 `AI_API_KEY_LAST_ACTIVE`). Auditado.
 */
export const PATCH = withAuthRoute<{ provider: string; keyId: string }>(
    async ({ req, auth, params }) => {
        const provider = keyRingProvider(params.provider)
        const body = await parseBody(req, aiApiKeySelectionSchema)
        if (!body.ok) return body.response
        return ok(await setAiApiKeySelected(provider, params.keyId, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)
