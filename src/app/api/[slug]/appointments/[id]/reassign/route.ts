import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { appointmentReassignSchema } from "@/features/agenda/schemas"
import { reassignAppointment } from "@/features/agenda/services/appointment-service"

export const runtime = "nodejs"

/** POST /api/{slug}/appointments/{id}/reassign — repassa o compromisso (só com `agenda.team`). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, appointmentReassignSchema)
        if (!body.ok) return body.response
        return ok(await reassignAppointment(ctx, params.id, body.data.responsavelId))
    },
    { permission: "agenda.team" },
)
