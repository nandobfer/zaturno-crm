import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listCampaignTemplates } from "@/features/campaigns/services/campaign-template-service"

/**
 * GET /api/{slug}/campaigns/whatsapp-templates[?refresh=true][&numero=] — templates APROVADOS do número de
 * envio da campanha (sem `numero`, o único ativo da empresa) para a etapa WhatsApp e a prévia da
 * mensagem no resumo/revisão. Leitura: `campaigns.view` (escolher e salvar exigem `campaigns.edit`).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => ok(await listCampaignTemplates(ctx, req.nextUrl.searchParams.get("refresh") === "true", req.nextUrl.searchParams.get("numero"))),
    { permission: "campaigns.view" },
)
