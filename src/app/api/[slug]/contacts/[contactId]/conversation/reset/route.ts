import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { resetContactConversation } from "@/features/conversations/services/conversation-reset"

/**
 * POST /api/{slug}/contacts/{contactId}/conversation/reset — reset completo do atendimento do contato (ZC-42):
 * apaga mensagens, pílulas, sessões e memórias do Agente Atendente. Irreversível.
 */
export const POST = withCompanyRoute<{ contactId: string }>(async ({ ctx, params }) => ok(await resetContactConversation(ctx, params.contactId)), {
    permission: "conversations.reset",
})
