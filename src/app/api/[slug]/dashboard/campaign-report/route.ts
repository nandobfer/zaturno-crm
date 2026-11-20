import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { campaignReportQuerySchema } from "@/features/dashboard/schemas"
import { campaignReport } from "@/features/dashboard/services/campaign-report"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/dashboard/campaign-report — relatório de uma campanha já disparada (aba "Por
 * campanha"): `campanhaId`, `de`/`ate` (dias), `regional`, `filial`, `vendedor` (listas por vírgula).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = campaignReportQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["regional", "filial", "vendedor"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await campaignReport(ctx, parsed.data))
    },
    { permission: "dashboard.campaign_report" },
)
