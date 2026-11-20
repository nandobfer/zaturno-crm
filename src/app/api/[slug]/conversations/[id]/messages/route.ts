import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { sendMessageSchema } from "@/features/conversations/schemas"
import { sendMessage } from "@/features/conversations/services/send-service"

/** POST /api/{slug}/conversations/{id}/messages — envio pelo canal WhatsApp com os guardas do compositor. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, sendMessageSchema)
        if (!body.ok) return body.response
        return created(await sendMessage(ctx, params.id, body.data))
    },
    { anyPermission: ["conversations.reply", "conversations.send_template"] },
)
