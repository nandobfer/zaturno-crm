import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mediaUploadUrlSchema } from "@/features/conversations/schemas"
import { createMessageUploadUrl } from "@/features/conversations/services/message-media-service"
import { ensureContactConversation } from "@/features/conversations/services/send-service"

/**
 * POST /api/{slug}/contacts/{contactId}/conversation/upload-url — iniciar conversa com template de
 * cabeçalho de mídia: garante a conversa do contato (escopo do cliente, opt-out) e devolve o PUT
 * pré-assinado do arquivo + `conversationId` (o envio segue por `conversations/{id}/messages`). A conversa é
 * a do contato no número escolhido (`?numero=`; vazio = o único ativo da empresa).
 */
export const POST = withCompanyRoute<{ contactId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, mediaUploadUrlSchema)
        if (!body.ok) return body.response
        const conversation = await ensureContactConversation(ctx, params.contactId, req.nextUrl.searchParams.get("numero"))
        return ok({ conversationId: String(conversation._id), ...(await createMessageUploadUrl(ctx, String(conversation._id), body.data)) })
    },
    { permission: "conversations.send_template" },
)
