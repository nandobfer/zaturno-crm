import { created, ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { appointmentInputSchema, appointmentQuerySchema } from "@/features/agenda/schemas"
import { createAppointment, listAppointments } from "@/features/agenda/services/appointment-service"

export const runtime = "nodejs"

/** GET /api/{slug}/appointments — compromissos do período (`de`/`ate`), da pessoa ou da equipe (`visao=equipe`, com `agenda.team`). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = appointmentQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["vendedor"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listAppointments(ctx, parsed.data))
    },
    { permission: "agenda.own" },
)

/** POST /api/{slug}/appointments — novo compromisso (fim depois do início; tipo ativo). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, appointmentInputSchema)
        if (!body.ok) return body.response
        return created(await createAppointment(ctx, body.data))
    },
    { permission: "agenda.own" },
)
