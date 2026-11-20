import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { releaseConversation } from "@/features/conversations/services/conversation-service"

/** POST /api/{slug}/conversations/{id}/release — devolve (só quem assumiu). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await releaseConversation(ctx, params.id)
        return ok({ devolvida: true })
    },
    { permission: "conversations.take" },
)
