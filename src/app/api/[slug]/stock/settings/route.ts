import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getStockSettings } from "@/features/stock/services/stock-service"

/** GET /api/{slug}/stock/settings — a empresa usa estoque? (fonte do estoque em Configurações › Fontes de dados). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getStockSettings(ctx.companyId)), { permission: "stock.view" })
