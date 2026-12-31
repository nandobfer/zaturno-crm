import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { policyImpactSchema } from "@/features/marketing/schemas"
import { previewPolicy } from "@/features/marketing/services/policy-service"

/** POST /api/integrations/marketing/policy/impact — efeito da alteração nos registros existentes (não grava). */
export const POST = withAuthRoute(
    async ({ req }) => {
        const body = await parseBody(req, policyImpactSchema)
        if (!body.ok) return body.response
        return ok(await previewPolicy(body.data.versao, body.data.prazos))
    },
    { permission: "integrations.marketing.edit" },
)
