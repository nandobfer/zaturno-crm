import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getProductStock } from "@/features/stock/services/stock-service"

/** GET /api/{slug}/products/{id}/stock — aba Estoque da ficha: o produto em todas as filiais da empresa. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getProductStock(ctx, params.id)), { permission: "stock.view" })
