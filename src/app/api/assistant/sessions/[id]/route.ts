import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { assistantSessionPatchSchema } from "@/features/assistant/schemas"
import { withAssistantRoute } from "@/features/assistant/server/route"
import { deleteSession, getSessionDetail, updateSession } from "@/features/assistant/server/sessions"

export const dynamic = "force-dynamic"

/** GET /api/assistant/sessions/{id} — conversa e mensagens (sem termos técnicos). Conversa de outra pessoa → 404. */
export const GET = withAssistantRoute<{ id: string }>(async ({ auth, params }) => ok(await getSessionDetail(params.id, auth.userId)))

/** PATCH — renomear ou arquivar. */
export const PATCH = withAssistantRoute<{ id: string }>(async ({ req, auth, params }) => {
    const body = await parseBody(req, assistantSessionPatchSchema)
    if (!body.ok) return body.response
    return ok(await updateSession(params.id, auth.userId, body.data))
})

/** DELETE — exclui a conversa (com as mensagens e as ações pendentes). */
export const DELETE = withAssistantRoute<{ id: string }>(async ({ auth, params }) => {
    await deleteSession(params.id, auth.userId)
    return ok({ id: params.id })
})
