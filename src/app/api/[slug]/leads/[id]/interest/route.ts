import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { interestSchema } from "@/features/funnel/schemas"
import { setInterest } from "@/features/funnel/services/lead-service"

/** PATCH /api/{slug}/leads/{id}/interest — nível definido pelo vendedor (limitado pela regra). */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, interestSchema)
        if (!body.ok) return body.response
        return ok(await setInterest(ctx, params.id, body.data.interesse))
    },
    { permission: "funnel.move" },
)
