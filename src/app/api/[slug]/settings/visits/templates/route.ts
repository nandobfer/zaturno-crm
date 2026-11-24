import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"

/** GET /api/{slug}/settings/visits/templates[?numero=] — templates aprovados do número de envio do lembrete da visita esquecida (issue #51). */
export const GET = withCompanyRoute(async ({ req, ctx }) => ok(await listApprovedTemplates(ctx, false, req.nextUrl.searchParams.get("numero"))), { permission: "settings.portfolio.visits" })
