import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getSiteOptions } from "@/features/marketing/sites/services/site-query"

/** GET /api/{slug}/marketing/sites/options — filiais e colunas de destino dos formulários (ZC-94). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getSiteOptions(ctx)), { anyPermission: ["marketing.view", "marketing.configure"] })
