import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientClassHistory } from "@/features/classificador/services/client-classificador-service"

/** GET /api/{slug}/clients/{id}/classificador/history — todas as mudanças de classe do cliente. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getClientClassHistory(ctx, params.id)), { permission: "clients.view" })
