import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { requestMessageTranscription } from "@/features/conversations/services/transcription-service"

/**
 * POST /api/{slug}/conversations/{id}/messages/{messageId}/transcription — "Transcrever" (áudio
 * antigo) ou "Tentar de novo" (falha). Qualquer pessoa que veja a conversa. Responde com a situação
 * (`pendente`); o texto chega pelo `message-updated` da conversa.
 */
export const POST = withCompanyRoute<{ id: string; messageId: string }>(
    async ({ ctx, params }) => ok(await requestMessageTranscription(ctx, params.id, params.messageId)),
    { permission: "conversations.view" },
)
