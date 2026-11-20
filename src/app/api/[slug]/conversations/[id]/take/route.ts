import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { takeConversation } from "@/features/conversations/services/conversation-service"

/** POST /api/{slug}/conversations/{id}/take — assume a conversa (só se estiver sem responsável). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await takeConversation(ctx, params.id)
        return ok({ assumida: true })
    },
    { permission: "conversations.take" },
)
