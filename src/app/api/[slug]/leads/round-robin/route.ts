import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { roundRobinSchema } from "@/features/funnel/schemas"
import { roundRobin } from "@/features/funnel/services/lead-service"

/** POST /api/{slug}/leads/round-robin — preenche só leads sem responsável, nunca troca. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, roundRobinSchema)
        if (!body.ok) return body.response
        return ok(await roundRobin(ctx, body.data.vendedores))
    },
    { permission: "funnel.round_robin" },
)
