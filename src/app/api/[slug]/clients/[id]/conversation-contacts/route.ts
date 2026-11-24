import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { newConversationContactSchema } from "@/features/clients/schemas"
import { addContactDetailed } from "@/features/clients/services/contact-service"
import { listStartContacts } from "@/features/conversations/services/start-contacts-service"

/**
 * GET /api/{slug}/clients/{id}/conversation-contacts — contatos do cliente para a nova conversa,
 * cada um com WhatsApp, opt-out, conversa existente e a ação (abrir, template ou bloqueado).
 */
export const GET = withCompanyRoute<{ id: string }>(async ({ req, ctx, params }) => ok(await listStartContacts(ctx, params.id, req.nextUrl.searchParams.get("numero"))), { permission: "conversations.send_template" })

/**
 * POST /api/{slug}/clients/{id}/conversation-contacts — "+ Novo número" da nova conversa: nome e
 * celular de WhatsApp (fixo/sem WhatsApp → 422; número de outro contato da empresa → 409). Número
 * de contato não identificado é vinculado ao cliente (conversa e histórico preservados).
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, newConversationContactSchema)
        if (!body.ok) return body.response
        const result = await addContactDetailed(ctx, params.id, { nome: body.data.nome, cargo: body.data.cargo, celular: body.data.celular, telefone: null, principal: false }, { exigirWhatsapp: true })
        return created({ contactId: result.contactId, vinculado: result.vinculado })
    },
    { permission: "clients.edit" },
)
