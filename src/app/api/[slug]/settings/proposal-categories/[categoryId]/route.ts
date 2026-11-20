import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { proposalCategorySchema } from "@/features/proposals/schemas"
import { removeProposalCategory, updateProposalCategory } from "@/features/proposals/services/proposal-category-service"

type Params = { categoryId: string }

/** PUT /api/{slug}/settings/proposal-categories/{categoryId} — renomear não muda as propostas já geradas. */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, proposalCategorySchema)
        if (!body.ok) return body.response
        return ok(await updateProposalCategory(ctx, params.categoryId, body.data))
    },
    { permission: "settings.sales.edit" },
)

/** DELETE — só categoria sem modelos e nunca a última. */
export const DELETE = withCompanyRoute<Params>(
    async ({ ctx, params }) => {
        await removeProposalCategory(ctx, params.categoryId)
        return ok({ removido: true })
    },
    { permission: "settings.sales.edit" },
)
