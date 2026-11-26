import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { getDisqualifyOptions } from "@/features/garimpeiro/services/disqualify-service"

/**
 * GET /api/{slug}/leads/disqualify-options — o que o funil precisa para "Desqualificar" (ZC-50): a ação configurada
 * (com a coluna de "Mover", que o arrastar intercepta) e os motivos ativos. Mesmas permissões da desqualificação.
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getDisqualifyOptions(ctx)), { anyPermission: ["funnel.move", "funnel.mark_lost"] })
