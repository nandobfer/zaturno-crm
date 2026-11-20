import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mediaUploadUrlSchema } from "@/features/conversations/schemas"
import { createMessageUploadUrl } from "@/features/conversations/services/message-media-service"

/**
 * POST /api/{slug}/conversations/{id}/messages/upload-url — URL pré-assinada de PUT para o
 * navegador subir o anexo direto ao storage (tipo e tamanho validados pelas regras do WhatsApp).
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, mediaUploadUrlSchema)
        if (!body.ok) return body.response
        return ok(await createMessageUploadUrl(ctx, params.id, body.data))
    },
    { permission: "conversations.reply" },
)
