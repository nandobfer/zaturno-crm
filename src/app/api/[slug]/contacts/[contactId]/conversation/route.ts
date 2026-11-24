import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { startConversationSchema } from "@/features/conversations/schemas"
import { startConversation } from "@/features/conversations/services/send-service"

/** POST /api/{slug}/contacts/{contactId}/conversation — inicia conversa (só template) no número escolhido (`whatsappNumberId`). */
export const POST = withCompanyRoute<{ contactId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, startConversationSchema)
        if (!body.ok) return body.response
        const { whatsappNumberId, ...template } = body.data
        return created(await startConversation(ctx, params.contactId, template, whatsappNumberId))
    },
    { permission: "conversations.send_template" },
)
