import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { proposalSendSchema } from "@/features/proposals/schemas"
import { sendProposal } from "@/features/proposals/services/proposal-send-service"

/**
 * POST /api/{slug}/leads/{id}/proposals/{proposalId}/send — envia o PDF pela conversa do contato
 * (documento com a janela aberta; template com cabeçalho de documento com ela fechada). Os guardas
 * e permissões do atendimento também valem (responder ou enviar template).
 */
export const POST = withCompanyRoute<{ id: string; proposalId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, proposalSendSchema)
        if (!body.ok) return body.response
        return created(await sendProposal(ctx, params.id, params.proposalId, body.data))
    },
    { permission: "proposals.send" },
)
