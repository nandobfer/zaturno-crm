import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { appointmentRescheduleSchema } from "@/features/agenda/schemas"
import { rescheduleAppointment } from "@/features/agenda/services/appointment-service"

export const runtime = "nodejs"

/** POST /api/{slug}/appointments/{id}/reschedule — reagenda (arrastar na Agenda): dia, início e fim. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, appointmentRescheduleSchema)
        if (!body.ok) return body.response
        return ok(await rescheduleAppointment(ctx, params.id, body.data))
    },
    { permission: "agenda.own" },
)
