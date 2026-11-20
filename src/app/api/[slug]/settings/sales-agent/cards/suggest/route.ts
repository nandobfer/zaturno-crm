import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { suggestKnowledgeCards } from "@/features/sales-agent/services/cards-service"

export const maxDuration = 300

/** POST /api/{slug}/settings/sales-agent/cards/suggest — rascunhos das famílias sem ficha (IA). */
export const POST = withCompanyRoute(async ({ ctx }) => ok(await suggestKnowledgeCards(ctx)), { permission: "sales_agent.configure" })
