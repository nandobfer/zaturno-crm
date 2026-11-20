import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { proposalCategorySchema } from "@/features/proposals/schemas"
import { createProposalCategory, listProposalCategories } from "@/features/proposals/services/proposal-category-service"

/** GET /api/{slug}/settings/proposal-categories — categorias dos modelos (cria "Propostas" se não houver). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listProposalCategories(ctx)), { permission: "settings.sales.view" })

/** POST — nova categoria (editar modelos com escopo global; nome único sem acento/maiúsculas). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, proposalCategorySchema)
        if (!body.ok) return body.response
        return created(await createProposalCategory(ctx, body.data))
    },
    { permission: "settings.sales.edit" },
)
