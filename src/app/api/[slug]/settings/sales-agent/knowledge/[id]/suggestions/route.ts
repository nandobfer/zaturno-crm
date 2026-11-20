import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listKnowledgeSuggestions } from "@/features/sales-agent/knowledge/review-service"

/** GET /api/{slug}/settings/sales-agent/knowledge/{id}/suggestions — sugestões pendentes do documento (revisão em três abas). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await listKnowledgeSuggestions(ctx, params.id)), { permission: "sales_agent.configure" })
