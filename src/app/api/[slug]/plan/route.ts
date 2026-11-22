import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getCompanyPlanOverview } from "@/features/company-plan/services/plan-limits"

/** GET /api/{slug}/plan — Meu plano: plano, cobrança, ciclo atual e o consumo de cada recurso (ZC-12). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getCompanyPlanOverview(String(ctx.companyId))), { permission: "company_plan.view" })
