import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ignoreAlertSchema } from "@/features/alerts/schemas"
import { ignoreAlert } from "@/features/alerts/services/alert-service"

export const runtime = "nodejs"

/** POST /api/{slug}/alerts/{id}/ignore — ignora o alerta aberto com motivo (e detalhe em "Outro"); já fechado → 409. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, ignoreAlertSchema)
        if (!body.ok) return body.response
        return ok(await ignoreAlert(ctx, params.id, body.data))
    },
    { permission: "alerts.resolve" },
)
