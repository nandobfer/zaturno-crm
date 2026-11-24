import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/morning-summary/templates[?numero=] — templates aprovados do número de envio do resumo matinal. */
export const GET = withCompanyRoute(async ({ req, ctx }) => ok(await listApprovedTemplates(ctx, false, req.nextUrl.searchParams.get("numero"))), {
    permission: "settings.portfolio.morning_summary",
})
