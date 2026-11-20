import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { visitProposalOptions } from "@/features/visits/services/visit-service"

type Params = { id: string }

/** GET /api/{slug}/visits/{id}/proposals — propostas do cliente criadas durante a visita (resultado Proposta; issue #51). */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await visitProposalOptions(ctx, params.id)), { permission: "visits.checkin" })
