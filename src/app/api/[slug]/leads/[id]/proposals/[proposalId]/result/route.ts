import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { proposalResultSchema } from "@/features/proposals/schemas"
import { setProposalResult, undoProposalResult } from "@/features/proposals/services/proposal-service"

type Params = { id: string; proposalId: string }

/**
 * POST /api/{slug}/leads/{id}/proposals/{proposalId}/result — registrar ou trocar o resultado
 * (aprovada; reprovada com motivo). Aprovar não converte o lead nem muda a cotação (RN-022).
 */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, proposalResultSchema)
        if (!body.ok) return body.response
        return ok(await setProposalResult(ctx, params.id, params.proposalId, body.data))
    },
    { permission: "proposals.create" },
)

/** DELETE — desfazer o resultado: volta para Aguardando cliente (RN-041). */
export const DELETE = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await undoProposalResult(ctx, params.id, params.proposalId)), { permission: "proposals.create" })
