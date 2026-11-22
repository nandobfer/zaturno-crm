import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { OWN_BRANCHES_READ_KEYS } from "@/features/companies/constants"
import { getTotalFeatureUsage } from "@/features/company-plan/services/plan-limits"

/**
 * GET /api/{slug}/company/branches/usage — filiais ativas / limite do plano (indicador da aba Filiais). A contagem é
 * a MESMA da guarda de escrita (`countTotalFeature`).
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getTotalFeatureUsage(String(ctx.companyId), "filiais")), { anyPermission: OWN_BRANCHES_READ_KEYS })
