import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getCompanyPlanCatalog } from "@/features/company-plan/services/company-plan-service"

/** GET /api/{slug}/plan/plans — planos que a empresa pode ver no app: os ativos e o atual (mesmo descontinuado). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getCompanyPlanCatalog(String(ctx.companyId))), { permission: "company_plan.view" })
