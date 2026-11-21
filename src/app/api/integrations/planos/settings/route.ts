import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { plansUpdateSchema } from "@/features/plans/schemas"
import { getPlansSettings, updatePlans } from "@/features/plans/services/plans-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/planos/settings — planos da página inicial, na ordem de exibição. */
export const GET = withAuthRoute(async () => ok(await getPlansSettings()), { permission: "integrations.planos.view" })

/** PUT /api/integrations/planos/settings — troca a lista inteira (ao menos um plano). 409 em conflito de versão. */
export const PUT = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, plansUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updatePlans(body.data, auth))
    },
    { permission: "integrations.planos.edit" },
)
