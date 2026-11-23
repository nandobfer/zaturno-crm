import { parseBody } from "@/lib/auth/company-route"
import { assistantMessageSchema } from "@/features/assistant/schemas"
import { resolveOpenCompany, streamResponse, withAssistantRoute } from "@/features/assistant/server/route"
import { startTurn } from "@/features/assistant/server/runner"
import { loadOwnSession } from "@/features/assistant/server/sessions"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
/** O turno roda dentro da requisição (Vercel e Docker); o teto técnico do turno é 240 s. */
export const maxDuration = 300

/**
 * POST /api/assistant/sessions/{id}/messages — envia a mensagem e responde com o stream NDJSON do turno. A empresa
 * aberta (`slug`) é resolvida no servidor (sem acesso → 404 genérica). Ocupada → 409 `ASSISTANT_SESSION_BUSY`.
 */
export const POST = withAssistantRoute<{ id: string }>(async ({ req, auth, params }) => {
    const body = await parseBody(req, assistantMessageSchema)
    if (!body.ok) return body.response
    await loadOwnSession(params.id, auth.userId)
    const company = await resolveOpenCompany(auth, body.data.slug)
    const stream = await startTurn({
        identity: { userId: auth.userId, authId: auth.authId, sessionId: params.id, displayName: "", companySlug: company?.slug ?? null, companyId: company?.id ?? null },
        text: body.data.text,
        kind: "message",
        clientMessageId: body.data.clientMessageId ?? null,
        signal: req.signal,
        tela: body.data.tela ?? null,
    })
    return streamResponse(stream)
})
