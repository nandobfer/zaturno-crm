import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { appointmentTypeInputSchema } from "@/features/agenda/schemas"
import { createAppointmentType, listAppointmentTypes } from "@/features/agenda/services/appointment-type-service"

export const runtime = "nodejs"

/** GET /api/{slug}/settings/appointment-types — tipos de compromisso (fixos + da empresa), para Configurações e para a Agenda. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listAppointmentTypes(ctx)), { anyPermission: ["settings.portfolio.view", "agenda.own"] })

/** POST /api/{slug}/settings/appointment-types — novo tipo (nome, cor, ativo). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, appointmentTypeInputSchema)
        if (!body.ok) return body.response
        return created(await createAppointmentType(ctx, body.data))
    },
    { permission: "settings.portfolio.edit" },
)
