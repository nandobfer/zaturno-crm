import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { restoreFunnelBoard } from "@/features/funnel/services/funnel-board-service"

export const runtime = "nodejs"

/** POST /api/{slug}/funnel/restore — Restaurar padrão: colunas de fábrica, ordem e automações (não apaga colunas criadas). */
export const POST = withCompanyRoute(async ({ ctx }) => ok(await restoreFunnelBoard(ctx)), { permission: "funnel.columns.edit" })
