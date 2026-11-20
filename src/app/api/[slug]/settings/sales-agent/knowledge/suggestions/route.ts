import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { knowledgeDecisionSchema } from "@/features/sales-agent/knowledge/schemas"
import { decideKnowledgeSuggestions } from "@/features/sales-agent/knowledge/review-service"

/**
 * POST /api/{slug}/settings/sales-agent/knowledge/suggestions — aceita ou recusa sugestões (uma ou em
 * lote). Atributos e valores exigem também `settings.products.manage` (403 sem).
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, knowledgeDecisionSchema)
        if (!body.ok) return body.response
        return ok(await decideKnowledgeSuggestions(ctx, body.data))
    },
    { permission: "sales_agent.configure" },
)
