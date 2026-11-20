import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getGarimpeiroStatus } from "@/features/garimpeiro/services/status-service"

/** GET /api/{slug}/garimpeiro/status — ligado, classes e pares ativos (só exige acesso à empresa). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getGarimpeiroStatus(ctx.companyId)))
