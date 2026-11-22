import { parseBody } from "@/lib/auth/company-route"
import { assistantDecisionSchema } from "@/features/assistant/schemas"
import { decideAction } from "@/features/assistant/server/confirmations"
import { resolveOpenCompany, streamResponse, withAssistantRoute } from "@/features/assistant/server/route"
import { startTurn } from "@/features/assistant/server/runner"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 300

/**
 * POST /api/assistant/actions/{id} — Confirmar ou Cancelar uma ação pendente do chat. Uma decisão só (a segunda →
 * 409); a confirmação executa com o perfil revalidado e a política atual do administrador, e a conversa continua
 * com o resultado (stream NDJSON do turno seguinte).
 */
export const POST = withAssistantRoute<{ id: string }>(async ({ req, auth, params }) => {
    const body = await parseBody(req, assistantDecisionSchema)
    if (!body.ok) return body.response
    const company = await resolveOpenCompany(auth, body.data.slug)
    const outcome = await decideAction(params.id, body.data.decision, { userId: auth.userId, authId: auth.authId, displayName: "", companyId: company?.id ?? null })
    const summary = outcome.action.summary.split("\n")[0] ?? ""
    const text = outcome.status === "cancelled" ? `Cancelado: ${summary}` : outcome.status === "confirmed" ? `Confirmado: ${summary}` : `Confirmado, mas não deu certo: ${summary}`
    const modelText =
        outcome.status === "cancelled"
            ? `(A pessoa CANCELOU a ação pendente "${summary}". Nada foi executado.)`
            : `(A pessoa CONFIRMOU a ação "${summary}". Resultado da execução: ${outcome.result?.text ?? "sem resultado"})`
    // A continuação usa a empresa do turno que pediu a confirmação (resolvida de novo; sem acesso → fora do CRM).
    const turnCompany = await resolveOpenCompany(auth, outcome.action.companySlug).catch(() => null)
    const stream = await startTurn({
        identity: { userId: auth.userId, authId: auth.authId, sessionId: String(outcome.action.sessionId), displayName: "", companySlug: turnCompany?.slug ?? null, companyId: turnCompany?.id ?? null },
        text,
        modelText,
        kind: "confirmation",
        signal: req.signal,
    })
    return streamResponse(stream)
})
