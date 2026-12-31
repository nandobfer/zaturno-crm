import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { policyUpdateSchema } from "@/features/marketing/schemas"
import { getPolicyDto, updatePolicy } from "@/features/marketing/services/policy-service"

/** GET /api/integrations/marketing/policy — prazos globais de Marketing (ZC-93). */
export const GET = withAuthRoute(async () => ok(await getPolicyDto()), { permission: "integrations.marketing.view" })

/** PUT — altera os prazos; reduzir exige a confirmação devolvida por `policy/impact`. */
export const PUT = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, policyUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updatePolicy(body.data, auth))
    },
    { permission: "integrations.marketing.edit" },
)
