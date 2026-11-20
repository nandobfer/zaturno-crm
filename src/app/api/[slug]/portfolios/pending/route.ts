import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listPending } from "@/features/portfolios/services/pending-service"

/** GET /api/{slug}/portfolios/pending — Carteiras › Pendências: pedidos aguardando e clientes perto de voltar ao Bolsão (issue #88). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listPending(ctx)), { permission: "portfolios.view" })
