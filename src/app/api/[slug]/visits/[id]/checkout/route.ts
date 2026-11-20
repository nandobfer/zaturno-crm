import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { checkoutSchema } from "@/features/visits/schemas"
import { checkOut } from "@/features/visits/services/visit-checkin-service"

export const runtime = "nodejs"

type Params = { id: string }

/**
 * POST /api/{slug}/visits/{id}/checkout — check-out (issue #51): resultado, motivo de "Sem venda", proposta,
 * formulário da visita e fotos. Devolve a visita e o próximo passo sugerido.
 */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, checkoutSchema)
        if (!body.ok) return body.response
        return ok(await checkOut(ctx, params.id, body.data))
    },
    { permission: "visits.checkin" },
)
