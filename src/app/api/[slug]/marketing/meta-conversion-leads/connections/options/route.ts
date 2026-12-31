import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getConnectionOptions } from "@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service"

/** GET /api/{slug}/marketing/meta-conversion-leads/connections/options — formulários ativos e eventos compatíveis. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getConnectionOptions(ctx)), { anyPermission: ["marketing.view", "marketing.configure"] })
