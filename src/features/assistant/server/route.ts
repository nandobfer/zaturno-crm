import type { NextRequest } from "next/server"
import { fail } from "@/lib/api/responses"
import { logApiError } from "@/lib/logger"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { buildCompanyContext } from "@/lib/auth/context"
import { AuthorizationError, authErrorResponse, isAuthorizationError } from "@/lib/auth/errors"
import { findActiveCompanyBySlug, getAuthContext } from "@/lib/auth/server"
import { getSessionAuthId } from "@/lib/auth/session"
import { assertTermsAccepted } from "@/lib/auth/terms"
import { assertCompanySetupDone } from "@/lib/auth/company-setup"
import { runWithAgentPrincipal } from "@/lib/auth/token-principal-store"

/**
 * Wrapper das rotas do chat do Agente Assistente (ZC-20). Exige só a pessoa logada (todo usuário logado usa o
 * assistente; as ferramentas é que seguem o perfil). Tudo roda dentro do principal `assistente`: o perfil é lido
 * da conta da sessão, sem "visualizar como" (o assistente age sempre como a pessoa real) — inclusive o stream do
 * turno, que continua depois de a resposta começar.
 */
export function withAssistantRoute<P extends Record<string, string> = Record<string, never>>(handler: (args: { req: NextRequest; auth: AuthContext; params: P }) => Promise<Response>) {
    return async (req: NextRequest, context: { params: Promise<P> }) => {
        let userId: string | undefined
        try {
            const authId = await getSessionAuthId()
            if (!authId) throw new AuthorizationError(401)
            return await runWithAgentPrincipal({ canal: "assistente", authId, userId: "", sessaoId: "" }, async () => {
                const auth = await getAuthContext()
                userId = auth.userId
                await assertTermsAccepted(auth)
                assertCompanySetupDone(auth)
                const params = context?.params ? await context.params : ({} as P)
                return handler({ req, auth, params })
            })
        } catch (error) {
            if (isAuthorizationError(error)) return authErrorResponse(error)
            if (error instanceof DomainError) return fail(error.status, error.message, error.code, error.details)
            logApiError({ route: req.nextUrl?.pathname ?? "", method: req.method, error, userId })
            return fail(500, "Erro interno. Tente novamente.")
        }
    }
}

/** Empresa aberta no navegador (slug do corpo), resolvida no servidor: sem acesso ou inexistente → 404 genérica. */
export async function resolveOpenCompany(auth: AuthContext, slug: string | null | undefined): Promise<{ slug: string; id: string } | null> {
    const value = slug?.trim().toLowerCase()
    if (!value) return null
    const company = await findActiveCompanyBySlug(value)
    const ctx = company ? buildCompanyContext(auth, company) : null
    if (!ctx) throw new AuthorizationError(404)
    return { slug: ctx.company.slug, id: ctx.companyId }
}

/** Resposta NDJSON do turno. */
export function streamResponse(stream: ReadableStream<Uint8Array>): Response {
    return new Response(stream, { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } })
}
