import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientGarimpeiro } from "@/features/garimpeiro/services/client-garimpeiro-service"

/** GET /api/{slug}/clients/{id}/garimpeiro — classe, nota, sinais, recompra e última mudança de classe. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getClientGarimpeiro(ctx, params.id)), { permission: "clients.view" })
