import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { clientLocationSchema } from "@/features/visits/schemas"
import { clientVisitSummary, correctClientLocation } from "@/features/visits/services/visit-checkin-service"

type Params = { id: string }

/** GET /api/{slug}/clients/{id}/location — localização do cliente e o ciclo de visita (ficha; issue #51). */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await clientVisitSummary(ctx, params.id)), { permission: "clients.view" })

/** PUT /api/{slug}/clients/{id}/location — corrige a localização do cliente (Visitas, issue #51), auditada. */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, clientLocationSchema)
        if (!body.ok) return body.response
        return ok(await correctClientLocation(ctx, params.id, body.data))
    },
    { permission: "clients.edit" },
)
