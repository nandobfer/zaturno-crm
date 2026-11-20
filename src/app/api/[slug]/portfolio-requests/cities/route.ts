import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { requestCities } from "@/features/portfolios/services/request-service"

/** GET /api/{slug}/portfolio-requests/cities — cidades de preferência do "Pedir mais clientes" (issue #88). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await requestCities(ctx)), { permission: "clients.portfolio.request_more" })
