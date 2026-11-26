import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientClassificador } from "@/features/classificador/services/client-classificador-service"

/** GET /api/{slug}/clients/{id}/classificador — classe, nota, sinais, recompra e última mudança de classe. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getClientClassificador(ctx, params.id)), { permission: "clients.view" })
