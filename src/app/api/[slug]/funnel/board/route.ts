import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"

export const runtime = "nodejs"

/**
 * GET /api/{slug}/funnel/board — quadro do funil da empresa (colunas, ordem do kanban e automações, ZC-29).
 * Só exige acesso à empresa: os rótulos das etapas servem também ao dashboard, às campanhas e à ficha.
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getFunnelBoard(ctx.companyId)))
