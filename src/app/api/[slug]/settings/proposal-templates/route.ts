import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { proposalTemplateSchema } from "@/features/proposals/schemas"
import { createProposalTemplate, listProposalTemplates } from "@/features/proposals/services/proposal-template-service"

/** GET /api/{slug}/settings/proposal-templates — modelos visíveis no escopo de filial e as filiais editáveis. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listProposalTemplates(ctx)), { permission: "settings.sales.view" })

/** POST — novo modelo (filial no escopo; "Todas as filiais" exige escopo global). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, proposalTemplateSchema)
        if (!body.ok) return body.response
        return created(await createProposalTemplate(ctx, body.data))
    },
    { permission: "settings.sales.edit" },
)
