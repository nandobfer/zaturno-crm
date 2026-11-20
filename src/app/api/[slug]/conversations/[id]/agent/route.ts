import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { getConversationAgent } from "@/features/sales-agent/services/session-service"

/** GET /api/{slug}/conversations/{id}/agent — situação do Agente Vendedor na conversa. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getConversationAgent(ctx, params.id)), { permission: "conversations.view" })
