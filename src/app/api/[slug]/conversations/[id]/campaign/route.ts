import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { conversationCampaign } from "@/features/conversations/services/conversation-campaign"

/** GET /api/{slug}/conversations/{id}/campaign — campanha de onde a conversa veio (regras e período) ou `null`. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await conversationCampaign(ctx, params.id)), {
    permission: "conversations.view",
})
