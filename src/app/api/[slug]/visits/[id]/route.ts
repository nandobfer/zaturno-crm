import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getVisit } from "@/features/visits/services/visit-service"

type Params = { id: string }

/** GET /api/{slug}/visits/{id} — detalhe da visita com o formulário e as fotos (URLs assinadas; issue #51). */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await getVisit(ctx, params.id)), { permission: "visits.view" })
