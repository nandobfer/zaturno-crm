import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getVisitConfig } from "@/features/visits/services/visit-settings-service"

/** GET /api/{slug}/visits/config — Visitas ligado, raio, ciclo, motivos e formulário (para o check-in e o check-out; issue #51). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getVisitConfig(ctx.companyId)), { permission: "visits.view" })
