import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { approveRequest } from "@/features/portfolios/services/request-service"

/** POST /api/{slug}/portfolio-requests/{id}/approve — aprova o pedido de um cliente (issue #88). */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await approveRequest(ctx, params.id)), { permission: "portfolios.requests.decide" })
