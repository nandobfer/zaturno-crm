import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { proposalTemplateSchema } from "@/features/proposals/schemas"
import { removeProposalTemplate, updateProposalTemplate } from "@/features/proposals/services/proposal-template-service"

type Params = { templateId: string }

/** PUT /api/{slug}/settings/proposal-templates/{templateId} — a filial de origem e a de destino precisam estar no escopo. */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, proposalTemplateSchema)
        if (!body.ok) return body.response
        return ok(await updateProposalTemplate(ctx, params.templateId, body.data))
    },
    { permission: "settings.sales.edit" },
)

/** DELETE — propostas já emitidas guardam o próprio texto e PDF. */
export const DELETE = withCompanyRoute<Params>(
    async ({ ctx, params }) => {
        await removeProposalTemplate(ctx, params.templateId)
        return ok({ removido: true })
    },
    { permission: "settings.sales.edit" },
)
