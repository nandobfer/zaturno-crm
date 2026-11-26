import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { criterionInputSchema } from "@/features/garimpeiro/schemas"
import { createCriterion } from "@/features/garimpeiro/services/settings-service"

/** POST /api/{slug}/settings/garimpeiro/criteria — novo critério da empresa alvo ideal (sem limite de quantidade). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, criterionInputSchema)
        if (!body.ok) return body.response
        return ok(await createCriterion(ctx, body.data))
    },
    { permission: "garimpeiro.configure" },
)
