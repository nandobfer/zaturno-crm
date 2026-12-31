import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { eventUpdateSchema } from "@/features/marketing/conversions/schemas"
import { getEvent, updateEvent } from "@/features/marketing/conversions/services/event-definition-service"

/** GET /api/{slug}/marketing/events/{eventId} */
export const GET = withCompanyRoute<{ eventId: string }>(async ({ ctx, params }) => ok(await getEvent(ctx, params.eventId)), { anyPermission: ["marketing.view", "marketing.configure"] })

/** PATCH — edita, ativa ou desativa, sobre a versão lida (409 se outra pessoa alterou). */
export const PATCH = withCompanyRoute<{ eventId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, eventUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateEvent(ctx, params.eventId, body.data))
    },
    { permission: "marketing.configure" },
)
