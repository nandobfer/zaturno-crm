import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientHistory } from "@/features/clients/services/client-history-service"

type Params = { id: string }

/** GET /api/{slug}/clients/{id}/history — "Histórico de alterações" do cliente (as 50 mais recentes). */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await getClientHistory(ctx, params.id)), { permission: "clients.view" })
