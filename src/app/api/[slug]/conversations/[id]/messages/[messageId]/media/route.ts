import { NextResponse } from "next/server"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { resolveMessageMediaUrl } from "@/features/conversations/services/message-media-service"

/**
 * GET /api/{slug}/conversations/{id}/messages/{messageId}/media[?download=1] — redireciona (302)
 * para a URL assinada do arquivo. Mídia recebida ainda não baixada responde 404
 * `MEDIA_UNAVAILABLE` (mídia recebida baixada da Meta sob demanda; expirada após 30 dias).
 */
export const GET = withCompanyRoute<{ id: string; messageId: string }>(
    async ({ req, ctx, params }) => {
        const url = await resolveMessageMediaUrl(ctx, params.id, params.messageId, req.nextUrl.searchParams.get("download") === "1")
        const response = NextResponse.redirect(url, 302)
        response.headers.set("Cache-Control", "private, no-store")
        return response
    },
    { permission: "conversations.view" },
)
