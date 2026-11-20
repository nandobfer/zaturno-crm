import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { appointmentTypeUpdateSchema } from "@/features/agenda/schemas"
import { updateAppointmentType } from "@/features/agenda/services/appointment-type-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/settings/appointment-types/{id} — renomeia, troca a cor ou ativa/desativa (fixos: 422). */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, appointmentTypeUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateAppointmentType(ctx, params.id, body.data))
    },
    { permission: "settings.portfolio.edit" },
)
