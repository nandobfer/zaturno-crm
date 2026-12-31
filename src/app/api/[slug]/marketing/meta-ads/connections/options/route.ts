import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getConnectionOptions } from "@/features/marketing/conversions/destinations/meta-web/connection-service"

/** GET /api/{slug}/marketing/meta-ads/connections/options — sites e eventos comerciais. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getConnectionOptions(ctx)), { anyPermission: ["marketing.view", "marketing.configure"] })
