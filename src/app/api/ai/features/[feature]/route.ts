import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { fail, ok } from "@/lib/api/responses"
import { AI_FEATURE_IDS, type AiFeatureId } from "@/features/ai/constants"
import { aiFeatureSchema, getAiFeature, saveAiFeature } from "@/features/ai/server/settings"

const isFeature = (value: string): value is AiFeatureId => (AI_FEATURE_IDS as readonly string[]).includes(value)

/** GET /api/ai/features/{uso} — configuração e disponibilidade de um uso de IA (`AI_FEATURE_IDS`). */
export const GET = withAuthRoute<{ feature: string }>(
    async ({ params }) => {
        if (!isFeature(params.feature)) return fail(404, "Uso de IA não encontrado")
        return ok(await getAiFeature(params.feature))
    },
    { permission: "integrations.ai.view" },
)

/**
 * PUT /api/ai/features/{uso} — grava a configuração inteira (auditada), validada pelo schema do próprio
 * uso (`aiFeatureSchema`): todo uso de `AI_FEATURE_IDS` é gravável, sem lista paralela aqui.
 */
export const PUT = withAuthRoute<{ feature: string }>(
    async ({ req, auth, params }) => {
        if (!isFeature(params.feature)) return fail(404, "Uso de IA não encontrado")
        const feature = params.feature
        const body = await parseBody(req, aiFeatureSchema(feature))
        if (!body.ok) return body.response
        return ok(await saveAiFeature(feature, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)
