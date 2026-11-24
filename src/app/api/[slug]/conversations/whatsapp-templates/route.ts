import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"
import { templateNumberFor } from "@/features/conversations/services/template-service"

/**
 * GET /api/{slug}/conversations/whatsapp-templates[?numero=] — templates aprovados do número escolhido na Nova
 * conversa, no formato do mapa de variáveis (o mesmo da etapa WhatsApp da campanha).
 */
export const GET = withCompanyRoute(async ({ req, ctx }) => ok(await listApprovedTemplates(ctx, false, await templateNumberFor(ctx, req.nextUrl.searchParams))), {
    permission: "conversations.send_template",
})
