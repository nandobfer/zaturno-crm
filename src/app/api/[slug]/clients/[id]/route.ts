import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { clientUpdateSchema } from "@/features/clients/schemas"
import { getClient, updateClient } from "@/features/clients/services/client-service"
import type { ClientProfileDto } from "@/features/clients/types"
import { getClientLead } from "@/features/funnel/services/lead-query"
import { getConversationPreview } from "@/features/conversations/services/conversation-preview"

type Params = { id: string }

/**
 * GET /api/{slug}/clients/{id} — ficha (FR-028): cadastro, contatos, memórias, lead (se o
 * usuário vê o funil) e prévia da conversa (se vê o atendimento). PATCH — edição.
 */
export const GET = withCompanyRoute<Params>(
    async ({ ctx, params }) => {
        const client = await getClient(ctx, params.id)
        const [lead, conversa] = await Promise.all([getClientLead(ctx, params.id), getConversationPreview(ctx, params.id)])
        return ok<ClientProfileDto>({ ...client, lead, conversa })
    },
    { permission: "clients.view" },
)

export const PATCH = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, clientUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateClient(ctx, params.id, body.data))
    },
    { permission: "clients.edit" },
)
