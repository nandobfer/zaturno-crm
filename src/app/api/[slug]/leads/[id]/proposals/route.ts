import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { proposalEmitSchema } from "@/features/proposals/schemas"
import { emitProposal, listLeadProposals } from "@/features/proposals/services/proposal-service"

type Params = { id: string }

/** GET /api/{slug}/leads/{id}/proposals — propostas do lead (escopo do lead), mais recentes primeiro. */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await listLeadProposals(ctx, params.id)), { permission: "proposals.view" })

/** POST — emite a proposta de uma cotação aberta (gera o PDF; mesma cotação = nova versão). */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, proposalEmitSchema)
        if (!body.ok) return body.response
        return created(await emitProposal(ctx, params.id, body.data))
    },
    { permission: "proposals.create" },
)
