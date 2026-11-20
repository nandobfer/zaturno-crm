import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { activateAiApiKey, keyRingProvider } from "@/features/ai/server/api-keys"

/** POST /api/ai/providers/{provider}/keys/{keyId}/activate — passa a usar esta chave no provedor. Auditado. */
export const POST = withAuthRoute<{ provider: string; keyId: string }>(async ({ auth, params }) => ok(await activateAiApiKey(keyRingProvider(params.provider), params.keyId, auth)), { permission: "integrations.ai.edit" })
