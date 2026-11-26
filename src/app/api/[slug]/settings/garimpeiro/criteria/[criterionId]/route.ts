import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { criterionPatchSchema } from "@/features/garimpeiro/schemas"
import { deleteCriterion, updateCriterion } from "@/features/garimpeiro/services/settings-service"

/** PATCH /api/{slug}/settings/garimpeiro/criteria/{criterionId} — edita, arquiva ou reativa. */
export const PATCH = withCompanyRoute<{ criterionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, criterionPatchSchema)
        if (!body.ok) return body.response
        return ok(await updateCriterion(ctx, params.criterionId, body.data))
    },
    { permission: "garimpeiro.configure" },
)

/** DELETE — só critério que nunca pontuou uma empresa (409 `CRITERION_IN_USE` nos demais). */
export const DELETE = withCompanyRoute<{ criterionId: string }>(async ({ ctx, params }) => ok(await deleteCriterion(ctx, params.criterionId)), { permission: "garimpeiro.configure" })
