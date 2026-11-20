import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"

/**
 * GET /api/{slug}/settings/morning-summary/templates — templates aprovados do número em uso no formato do mapa
 * de variáveis (o mesmo da campanha e da Nova conversa), para escolher o do Resumo matinal (issue #90).
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listApprovedTemplates(ctx)), { permission: "settings.portfolio.morning_summary" })
