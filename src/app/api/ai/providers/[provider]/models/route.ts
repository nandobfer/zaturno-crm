import { withAuthRoute } from "@/lib/auth/route"
import { fail, ok } from "@/lib/api/responses"
import { listAiModels } from "@/lib/ai/catalog"
import { AiProviderError } from "@/lib/ai/errors"
import { isAiProviderId } from "@/lib/ai/providers"

/** GET /api/ai/providers/{provider}/models?fresh=1 — modelos do provedor (cache de 2 min). */
export const GET = withAuthRoute<{ provider: string }>(
    async ({ req, params }) => {
        if (!isAiProviderId(params.provider)) return fail(404, "Provedor de IA não encontrado")
        try {
            return ok(await listAiModels(params.provider, { fresh: req.nextUrl.searchParams.get("fresh") === "1" }))
        } catch (error) {
            if (error instanceof AiProviderError) return fail(502, error.message, "AI_PROVIDER_ERROR")
            throw error
        }
    },
    { permission: "integrations.ai.view" },
)
