import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { reactionSchema } from "@/features/conversations/schemas"
import { reactToMessage } from "@/features/conversations/services/send-service"

/** POST /api/{slug}/conversations/{id}/messages/{messageId}/reaction — reação do atendente (`emoji: ""` remove). */
export const POST = withCompanyRoute<{ id: string; messageId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, reactionSchema)
        if (!body.ok) return body.response
        return ok(await reactToMessage(ctx, params.id, params.messageId, body.data.emoji))
    },
    { permission: "conversations.reply" },
)
