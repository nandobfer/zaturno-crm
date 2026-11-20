import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"

/** GET /api/{slug}/settings/visits/templates — templates aprovados do número em uso para o lembrete da visita esquecida (issue #51). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listApprovedTemplates(ctx)), { permission: "settings.portfolio.visits" })
