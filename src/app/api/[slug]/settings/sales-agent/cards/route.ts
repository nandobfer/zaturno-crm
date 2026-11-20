import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { listKnowledgeCards } from "@/features/sales-agent/services/cards-service"
import { assertCanConfigure } from "@/features/sales-agent/services/settings-service"

/** GET /api/{slug}/settings/sales-agent/cards — famílias e fichas de conhecimento. */
export const GET = withCompanyRoute(async ({ ctx }) => {
    await assertCanConfigure(ctx)
    return ok(await listKnowledgeCards(ctx))
}, { permission: "sales_agent.configure" })
