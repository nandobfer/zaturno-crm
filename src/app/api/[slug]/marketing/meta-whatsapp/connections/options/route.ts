import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getConnectionOptions } from "@/features/marketing/conversions/destinations/meta-whatsapp/connection-service"

/** GET /api/{slug}/marketing/meta-whatsapp/connections/options — números oficiais e eventos compatíveis. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getConnectionOptions(ctx)), { anyPermission: ["marketing.view", "marketing.configure"] })
