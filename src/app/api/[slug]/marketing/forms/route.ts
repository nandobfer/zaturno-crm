import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listMarketingForms } from "@/features/marketing/services/journey-query"

/** GET /api/{slug}/marketing/forms — formulários da Meta dos leads que a pessoa alcança (filtro do funil). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listMarketingForms(ctx)), { permission: "marketing.view" })
