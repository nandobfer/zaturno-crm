import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { appointmentCancelSchema } from "@/features/agenda/schemas"
import { cancelAppointment } from "@/features/agenda/services/appointment-service"

export const runtime = "nodejs"

/** POST /api/{slug}/appointments/{id}/cancel — cancela o compromisso (motivo opcional). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, appointmentCancelSchema)
        if (!body.ok) return body.response
        return ok(await cancelAppointment(ctx, params.id, body.data))
    },
    { permission: "agenda.own" },
)
