import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listPortfolioSellers } from "@/features/portfolios/services/portfolios-access"

/** GET /api/{slug}/portfolios/sellers — vendedores das filiais de quem gere (destinos e coberturas, issue #88). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listPortfolioSellers(ctx)), { permission: "portfolios.view" })
