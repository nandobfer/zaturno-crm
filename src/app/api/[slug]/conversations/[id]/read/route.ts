import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { markConversationRead } from "@/features/conversations/services/conversation-service"

/** POST /api/{slug}/conversations/{id}/read — zera as não lidas de quem é responsável. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await markConversationRead(ctx, params.id)
        return ok({ lida: true })
    },
    { permission: "conversations.view" },
)
