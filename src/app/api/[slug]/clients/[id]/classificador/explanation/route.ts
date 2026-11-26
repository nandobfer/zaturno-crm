import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientExplanation } from "@/features/classificador/services/client-classificador-service"

/** GET /api/{slug}/clients/{id}/classificador/explanation — "Por que {classe}?" em linguagem natural (ou `null`). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getClientExplanation(ctx, params.id)), { permission: "clients.view" })
