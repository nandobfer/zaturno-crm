import { withAuthRoute } from "@/lib/auth/route"
import { fail, ok } from "@/lib/api/responses"
import { AiProviderError } from "@/lib/ai/errors"
import { isAiProviderId } from "@/lib/ai/providers"

/**
 * GET /api/ai/providers/{provider}/credits — saldo de créditos e total já usado (USD) do provedor,
 * lidos na hora e somados entre TODAS as chaves cadastradas (a que falha fica fora da soma e vai em
 * `keys.failures`; todas falhando → 502). Só o Vercel AI Gateway informa (os demais → 404).
 */
export const GET = withAuthRoute<{ provider: string }>(
    async ({ req, params }) => {
        if (!isAiProviderId(params.provider) || params.provider !== "vercel-gateway") return fail(404, "Provedor de IA sem créditos consultáveis")
        try {
            const { getVercelGatewayCreditsTotal } = await import("@/lib/ai/vercel-gateway")
            return ok(await getVercelGatewayCreditsTotal(req.signal))
        } catch (error) {
            if (error instanceof AiProviderError) return fail(502, error.message, "AI_PROVIDER_ERROR")
            throw error
        }
    },
    { permission: "integrations.ai.view" },
)
