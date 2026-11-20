import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { memoryInputSchema } from "@/features/ai/schemas"
import { archiveContactMemoryByUser, updateContactMemoryByUser } from "@/features/sales-agent/services/contact-memory-service"

/** PATCH /api/{slug}/conversations/{id}/contact-memories/{memoryId} — edita a memória do contato. */
export const PATCH = withCompanyRoute<{ id: string; memoryId: string }>(async ({ req, ctx, params }) => {
    const body = await parseBody(req, memoryInputSchema)
    if (!body.ok) return body.response
    return ok(await updateContactMemoryByUser(ctx, params.id, params.memoryId, body.data.texto))
}, { permission: "conversations.contact_memories" })

/** DELETE /api/{slug}/conversations/{id}/contact-memories/{memoryId} — exclui (arquiva) a memória. */
export const DELETE = withCompanyRoute<{ id: string; memoryId: string }>(async ({ ctx, params }) => {
    await archiveContactMemoryByUser(ctx, params.id, params.memoryId)
    return ok({ id: params.memoryId })
}, { permission: "conversations.contact_memories" })
