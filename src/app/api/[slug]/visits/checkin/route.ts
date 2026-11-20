import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { checkinSchema } from "@/features/visits/schemas"
import { checkIn } from "@/features/visits/services/visit-checkin-service"

export const runtime = "nodejs"

/**
 * POST /api/{slug}/visits/checkin — check-in (issue #51): localização e/ou fotos, horário real do aparelho, id
 * gerado no aparelho (o reenvio não duplica). Fora do raio exige justificativa (422); outra visita aberta → 409.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, checkinSchema)
        if (!body.ok) return body.response
        return created(await checkIn(ctx, body.data))
    },
    { permission: "visits.checkin" },
)
