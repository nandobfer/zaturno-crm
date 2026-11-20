import { withAuthRoute } from "@/lib/auth/route"
import { fail, ok, validationError } from "@/lib/api/responses"
import { isAiProviderId } from "@/lib/ai/providers"
import { aiUsageQuerySchema } from "@/features/ai/usage"
import { getAiUsage } from "@/features/ai/server/usage"

/**
 * GET /api/ai/providers/{provider}/usage?from&to&key — consumo do provedor (aba Consumo), recortado pela
 * chave de API (`all`, id da chave, `none` ou `removed`; outro valor → 422). Sessão interna.
 */
export const GET = withAuthRoute<{ provider: string }>(
    async ({ req, params }) => {
        if (!isAiProviderId(params.provider)) return fail(404, "Provedor de IA não encontrado")
        const parsed = aiUsageQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await getAiUsage(params.provider, parsed.data))
    },
    { permission: "integrations.ai.view" },
)
