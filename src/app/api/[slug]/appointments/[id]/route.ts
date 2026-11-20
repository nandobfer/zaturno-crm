import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { appointmentUpdateSchema } from "@/features/agenda/schemas"
import { updateAppointment } from "@/features/agenda/services/appointment-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/appointments/{id} — tipo, dia, horas, observações ou lead. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, appointmentUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateAppointment(ctx, params.id, body.data))
    },
    { permission: "agenda.own" },
)
