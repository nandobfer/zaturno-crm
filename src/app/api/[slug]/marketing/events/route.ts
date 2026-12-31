import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { eventCreateSchema } from "@/features/marketing/conversions/schemas"
import { createEvent, listEvents } from "@/features/marketing/conversions/services/event-definition-service"

/** GET /api/{slug}/marketing/events — eventos comerciais (ZC-95); `marketing.view` ou `marketing.configure`. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listEvents(ctx)), { anyPermission: ["marketing.view", "marketing.configure"] })

/** POST — cria o evento (auditado; exige todas as filiais). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, eventCreateSchema)
        if (!body.ok) return body.response
        return created(await createEvent(ctx, body.data))
    },
    { permission: "marketing.configure" },
)
