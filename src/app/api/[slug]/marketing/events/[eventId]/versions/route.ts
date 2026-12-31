import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listEventVersions } from "@/features/marketing/conversions/services/event-definition-service"

/** GET /api/{slug}/marketing/events/{eventId}/versions — da mais nova para a mais antiga. */
export const GET = withCompanyRoute<{ eventId: string }>(async ({ ctx, params }) => ok(await listEventVersions(ctx, params.eventId)), { anyPermission: ["marketing.view", "marketing.configure"] })
