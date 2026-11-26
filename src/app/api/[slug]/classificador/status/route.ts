import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClassificadorStatus } from "@/features/classificador/services/status-service"

/** GET /api/{slug}/classificador/status — ligado, classes e pares ativos (só exige acesso à empresa). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getClassificadorStatus(ctx.companyId)))
