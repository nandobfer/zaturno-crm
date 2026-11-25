import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { conversationResetSchema } from "@/features/conversations/schemas"
import { getContactResetOptions, resetContactConversation } from "@/features/conversations/services/conversation-reset"

/**
 * GET /api/{slug}/contacts/{contactId}/conversation/reset — opções do reset (ZC-42): os números em que o contato
 * tem conversa, se é preciso escolher um e quantas memórias do Agente Atendente ele tem. Sem credenciais.
 */
export const GET = withCompanyRoute<{ contactId: string }>(async ({ ctx, params }) => ok(await getContactResetOptions(ctx, params.contactId)), {
    permission: "conversations.reset",
})

/**
 * POST /api/{slug}/contacts/{contactId}/conversation/reset — reset do atendimento do contato (ZC-42), de todos os
 * números ou de um (`numero`), com as memórias do Agente Atendente quando é o último número com histórico ou
 * quando `apagarMemorias` pede. Irreversível. Corpo vazio = empresa com um número só (tudo do contato).
 */
export const POST = withCompanyRoute<{ contactId: string }>(
    async ({ ctx, params, req }) => {
        const raw = await req.text()
        const body = await parseBody(new Request(req.url, { method: "POST", body: raw.trim() || "{}" }), conversationResetSchema)
        if (!body.ok) return body.response
        return ok(await resetContactConversation(ctx, params.contactId, body.data))
    },
    { permission: "conversations.reset" },
)
