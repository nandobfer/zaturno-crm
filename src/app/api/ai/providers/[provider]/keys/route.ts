import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { createAiApiKeySchema } from "@/features/ai/api-keys"
import { createAiApiKey, keyRingProvider, listAiApiKeys } from "@/features/ai/server/api-keys"

/** GET /api/ai/providers/{provider}/keys — chaveiro do provedor (sem segredos). */
export const GET = withAuthRoute<{ provider: string }>(async ({ params }) => ok(await listAiApiKeys(keyRingProvider(params.provider))), { permission: "integrations.ai.view" })

/** POST /api/ai/providers/{provider}/keys — nova chave nomeada (a primeira já entra em uso). Auditado. */
export const POST = withAuthRoute<{ provider: string }>(
    async ({ req, auth, params }) => {
        const provider = keyRingProvider(params.provider)
        const body = await parseBody(req, createAiApiKeySchema)
        if (!body.ok) return body.response
        return ok(await createAiApiKey(provider, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)
