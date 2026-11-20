import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getCurrentVisit } from "@/features/visits/services/visit-service"

/** GET /api/{slug}/visits/current — visita em andamento de quem está logado (issue #51). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getCurrentVisit(ctx)), { permission: "visits.checkin" })
