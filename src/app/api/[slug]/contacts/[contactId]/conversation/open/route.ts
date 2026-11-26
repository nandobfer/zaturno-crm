import { z } from "zod"
import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { openWebConversation } from "@/features/conversations/services/send-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const openSchema = z.object({ whatsappNumberId: z.string().regex(/^[a-f0-9]{24}$/i, "Escolha uma instância de WhatsApp Web") })

/**
 * POST /api/{slug}/contacts/{contactId}/conversation/open — Nova conversa pelo WhatsApp Web (ZC-47): abre a conversa do
 * contato na instância escolhida, sem template; quem inicia fica responsável.
 */
export const POST = withCompanyRoute<{ contactId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, openSchema)
        if (!body.ok) return body.response
        return ok(await openWebConversation(ctx, params.contactId, body.data.whatsappNumberId))
    },
    { permission: "conversations.reply" },
)
