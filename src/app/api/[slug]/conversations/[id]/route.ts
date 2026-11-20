import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getConversationDetail } from "@/features/conversations/services/conversation-query"

/** GET /api/{slug}/conversations/{id} — cabeçalho da conversa (contato, cliente, janela, responsável). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getConversationDetail(ctx, params.id)), {
    permission: "conversations.view",
})
