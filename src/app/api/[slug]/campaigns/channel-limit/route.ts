import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getChannelLimit } from "@/features/campaigns/services/channel-limit-service"

/**
 * GET /api/{slug}/campaigns/channel-limit[?numero=] — limite de 24 h do número de envio (sem `numero`, o único ativo
 * da empresa), lido na Meta a cada consulta, com a fonte (`numero` | `numero_legado` | `conta`). Sem o dado → 502
 * `CHANNEL_LIMIT_UNAVAILABLE` (o plano e a submissão travam).
 */
export const GET = withCompanyRoute(async ({ req, ctx }) => ok(await getChannelLimit(ctx, req.nextUrl.searchParams.get("numero"))), { permission: "campaigns.view" })
