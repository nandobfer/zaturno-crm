import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { bulkAssignConversationsSchema } from "@/features/conversations/schemas"
import { bulkAssignConversations } from "@/features/conversations/services/conversation-transfer"

/**
 * POST /api/{slug}/conversations/assign — atribuição/transferência em lote (GO-DEV-710). Um bloco
 * por chamada (o cliente divide a seleção); responde `{ aplicadas, ignoradas[{ id, motivo }] }`.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, bulkAssignConversationsSchema)
        if (!body.ok) return body.response
        return ok(await bulkAssignConversations(ctx, body.data.conversationIds, body.data.responsavelId))
    },
    { permission: "conversations.assign" },
)
