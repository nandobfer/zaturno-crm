import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"

/**
 * GET /api/{slug}/conversations/whatsapp-templates — templates aprovados do número de envio no
 * formato do mapa de variáveis (o mesmo da etapa WhatsApp da campanha), para a Nova conversa.
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listApprovedTemplates(ctx)), { permission: "conversations.send_template" })
