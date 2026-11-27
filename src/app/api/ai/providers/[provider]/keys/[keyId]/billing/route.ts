import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { aiKeyBillingSchema } from "@/features/ai-billing/schemas"
import { keyRingProvider, updateAiKeyBilling } from "@/features/ai/server/api-keys"

/**
 * PATCH /api/ai/providers/{provider}/keys/{keyId}/billing — plano de cobrança da chave (Pago por uso, Assinatura ou
 * Créditos; ZC-63). Provedor sem plano (JEV) ou chave desconhecida → 404. Auditado.
 */
export const PATCH = withAuthRoute<{ provider: string; keyId: string }>(
    async ({ req, auth, params }) => {
        const provider = keyRingProvider(params.provider)
        const body = await parseBody(req, aiKeyBillingSchema)
        if (!body.ok) return body.response
        return ok(await updateAiKeyBilling(provider, params.keyId, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)
