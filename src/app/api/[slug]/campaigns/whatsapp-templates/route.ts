import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listCampaignTemplates } from "@/features/campaigns/services/campaign-template-service"

/**
 * GET /api/{slug}/campaigns/whatsapp-templates[?refresh=true] — templates APROVADOS do número de
 * envio da empresa (definido em Configurações › WhatsApp) para a etapa WhatsApp e a prévia da
 * mensagem no resumo/revisão. Leitura: `campaigns.view` (escolher e salvar exigem `campaigns.edit`).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => ok(await listCampaignTemplates(ctx, req.nextUrl.searchParams.get("refresh") === "true")),
    { permission: "campaigns.view" },
)
