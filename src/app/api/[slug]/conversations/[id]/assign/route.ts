import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assignConversationSchema } from "@/features/conversations/schemas"
import { assignOrTransferConversation } from "@/features/conversations/services/conversation-transfer"

/**
 * POST /api/{slug}/conversations/{id}/assign — atribui (sem responsável, inclusive do Bolsão) ou
 * transfere (com responsável) a conversa para `responsavelId` (GO-DEV-710).
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, assignConversationSchema)
        if (!body.ok) return body.response
        return ok(await assignOrTransferConversation(ctx, params.id, body.data.responsavelId))
    },
    { permission: "conversations.assign" },
)
