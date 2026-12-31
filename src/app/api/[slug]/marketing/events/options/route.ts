import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getEventOptions } from "@/features/marketing/conversions/services/event-options-service"

/** GET /api/{slug}/marketing/events/options — colunas e tipos de compromisso que um evento pode usar. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getEventOptions(ctx)), { anyPermission: ["marketing.view", "marketing.configure"] })
